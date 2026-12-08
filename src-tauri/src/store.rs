use base64::{engine::general_purpose::STANDARD, Engine as _};
use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

use crate::codex::CodexProfile;
use crate::validate::{
    mask_key, normalize_or_default, normalize_supported_clients, trim, unique_strings,
    ValidationResult,
};
use crate::{APP_NAME, DEFAULT_CODEX_PROFILE_LABEL};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyRecord {
    pub id: String,
    pub label: String,
    pub base_url: String,
    pub masked_key: String,
    pub model: String,
    pub models: Vec<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub model_catalog_checked_at: String,
    #[serde(default = "default_supported_clients")]
    pub supported_clients: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub client_support_probes: Vec<String>,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub client_messages: HashMap<String, String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub active_clients: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub running_clients: Vec<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub client_support_checked_at: String,
    pub available: bool,
    pub status_code: u16,
    pub validation_message: String,
    pub active: bool,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub source: String,
    pub last_validated_at: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataUpdate {
    pub label: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
    pub models: Option<Vec<String>>,
    pub model_catalog_checked_at: Option<String>,
    pub available: Option<bool>,
    pub status_code: Option<u16>,
    pub validation_message: Option<String>,
    pub supported_clients: Option<Vec<String>>,
    pub client_support_probes: Option<Vec<String>>,
    pub client_messages: Option<HashMap<String, String>>,
    pub client_support_checked_at: Option<String>,
    pub last_validated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SecretPayload {
    mode: String,
    value: String,
}

const EXPORT_KIND: &str = "keydock-export";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedKey {
    pub label: String,
    pub base_url: String,
    pub api_key: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub models: Vec<String>,
    #[serde(default = "default_supported_clients")]
    pub supported_clients: Vec<String>,
    #[serde(default)]
    pub client_support_probes: Vec<String>,
    #[serde(default)]
    pub client_messages: HashMap<String, String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub client_support_checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportBundle {
    pub kind: String,
    pub version: u32,
    #[serde(default)]
    pub exported_at: String,
    pub keys: Vec<ExportedKey>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub added: usize,
    pub skipped: usize,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct KeyList {
    keys: Vec<KeyRecord>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct SecretRoot {
    secrets: HashMap<String, SecretPayload>,
}

#[derive(Debug, Clone)]
pub struct KeydockStore {
    keys_path: PathBuf,
    secrets_path: PathBuf,
}

impl KeydockStore {
    pub fn default() -> Self {
        Self::new(default_data_dir())
    }

    pub fn new(directory: impl Into<PathBuf>) -> Self {
        let directory = directory.into();
        Self {
            keys_path: directory.join("keys.json"),
            secrets_path: directory.join("secrets.json"),
        }
    }

    pub fn list(&self) -> Result<Vec<KeyRecord>, String> {
        Ok(read_json::<KeyList>(&self.keys_path)?.keys)
    }

    fn save_list(&self, records: Vec<KeyRecord>) -> Result<(), String> {
        write_json(&self.keys_path, &KeyList { keys: records })
    }

    fn secrets(&self) -> Result<SecretRoot, String> {
        read_json::<SecretRoot>(&self.secrets_path)
    }

    fn save_secrets(&self, root: &SecretRoot) -> Result<(), String> {
        write_json(&self.secrets_path, root)
    }

    fn protect(&self, secret: &str) -> SecretPayload {
        SecretPayload {
            mode: "plain-fallback".to_string(),
            value: STANDARD.encode(secret.as_bytes()),
        }
    }

    fn reveal(&self, payload: &SecretPayload) -> Result<String, String> {
        if payload.mode != "plain-fallback" {
            return Err("Unsupported secret storage mode.".to_string());
        }
        let bytes = STANDARD
            .decode(payload.value.as_bytes())
            .map_err(|error| error.to_string())?;
        String::from_utf8(bytes).map_err(|error| error.to_string())
    }

    pub fn add(
        &self,
        label: impl AsRef<str>,
        base_url: impl AsRef<str>,
        api_key: impl AsRef<str>,
        validation: &ValidationResult,
    ) -> Result<KeyRecord, String> {
        let mut records = self.list()?;
        let id = Uuid::new_v4().to_string();
        let timestamp = now_iso();
        let base_url = normalize_or_default(base_url)?;
        let models = unique_strings(validation.models.clone());
        let selected_model = if !trim(&validation.model).is_empty() {
            trim(&validation.model)
        } else {
            models.first().cloned().unwrap_or_default()
        };
        let record = KeyRecord {
            id: id.clone(),
            label: {
                let label = trim(label);
                if label.is_empty() {
                    "Untitled key".to_string()
                } else {
                    label
                }
            },
            base_url: base_url.clone(),
            masked_key: mask_key(&api_key),
            model: selected_model,
            models,
            model_catalog_checked_at: if validation.catalog_only {
                timestamp.clone()
            } else {
                String::new()
            },
            supported_clients: normalize_supported_clients(validation.supported_clients.clone()),
            client_support_probes: unique_strings(validation.client_support_probes.clone()),
            client_messages: clean_client_messages(validation.client_messages.clone()),
            active_clients: Vec::new(),
            running_clients: Vec::new(),
            client_support_checked_at: if validation.supported_clients.is_empty() {
                String::new()
            } else {
                timestamp.clone()
            },
            available: validation.valid,
            status_code: validation.status_code,
            validation_message: trim(&validation.message),
            active: false,
            source: String::new(),
            last_validated_at: timestamp.clone(),
            created_at: timestamp.clone(),
            updated_at: timestamp,
        };
        records.push(record.clone());

        let mut secrets = self.secrets()?;
        secrets.secrets.insert(id, self.protect(api_key.as_ref()));
        self.save_secrets(&secrets)?;
        self.save_list(records)?;
        Ok(record)
    }

    pub fn upsert_codex_profile(
        &self,
        profile: &CodexProfile,
    ) -> Result<Option<KeyRecord>, String> {
        if !profile.configured || profile.api_key.is_empty() {
            return Ok(None);
        }

        let mut records = self.list()?;
        let mut secrets = self.secrets()?;
        let timestamp = now_iso();
        let base_url = normalize_or_default(&profile.base_url)?;
        let models = unique_strings(profile.models.clone());
        let selected_model = if !trim(&profile.model).is_empty() {
            trim(&profile.model)
        } else {
            models.first().cloned().unwrap_or_default()
        };
        let masked_key = mask_key(&profile.api_key);

        let matching_index = records.iter().position(|item| {
            secrets
                .secrets
                .get(&item.id)
                .and_then(|payload| self.reveal(payload).ok())
                .map(|secret| secret == profile.api_key)
                .unwrap_or(false)
        });
        let record_id;
        if let Some(index) = matching_index {
            let record = &mut records[index];
            let key_changed = record.masked_key != masked_key;
            let base_changed = record.base_url != base_url;
            let model_changed = !selected_model.is_empty() && record.model != selected_model;
            if record.label.is_empty() {
                record.label = if profile.label.is_empty() {
                    DEFAULT_CODEX_PROFILE_LABEL.to_string()
                } else {
                    profile.label.clone()
                };
            }
            record.base_url = base_url;
            record.masked_key = masked_key;
            if !selected_model.is_empty() {
                record.model = selected_model;
            }
            if key_changed || base_changed {
                record.models.clear();
                record.model_catalog_checked_at.clear();
            }
            // Once the provider has returned a catalog, a local Codex cache
            // must not add unrelated models or replace an authenticated empty list.
            if record.model_catalog_checked_at.is_empty() {
                record.models = unique_strings(models.into_iter().chain(record.models.clone()));
            }
            if key_changed || base_changed || model_changed {
                record.supported_clients = Vec::new();
                record.client_support_probes = Vec::new();
                record.client_messages = HashMap::new();
            }
            mark_codex_configured(record, &timestamp);
            if !profile.message.is_empty() {
                record.validation_message = profile.message.clone();
            } else if record.validation_message.is_empty() {
                record.validation_message = "Imported from Codex config.".to_string();
            }
            record.updated_at = timestamp.clone();
            record_id = record.id.clone();
        } else {
            let record = KeyRecord {
                id: Uuid::new_v4().to_string(),
                label: if profile.label.is_empty() {
                    DEFAULT_CODEX_PROFILE_LABEL.to_string()
                } else {
                    profile.label.clone()
                },
                base_url: base_url.clone(),
                masked_key,
                model: selected_model,
                models,
                model_catalog_checked_at: String::new(),
                supported_clients: Vec::new(),
                client_support_probes: Vec::new(),
                client_messages: HashMap::new(),
                active_clients: Vec::new(),
                running_clients: Vec::new(),
                client_support_checked_at: String::new(),
                available: false,
                status_code: 0,
                validation_message: if profile.message.is_empty() {
                    "Codex is configured to use this key.".to_string()
                } else {
                    profile.message.clone()
                },
                active: false,
                source: "codex-config".to_string(),
                last_validated_at: String::new(),
                created_at: timestamp.clone(),
                updated_at: timestamp.clone(),
            };
            record_id = record.id.clone();
            records.push(record);
        }

        for item in &mut records {
            item.active = item.id == record_id;
            if item.active {
                item.updated_at = timestamp.clone();
            }
        }
        secrets
            .secrets
            .insert(record_id.clone(), self.protect(&profile.api_key));
        let saved = records.iter().find(|item| item.id == record_id).cloned();
        self.save_secrets(&secrets)?;
        self.save_list(records)?;
        Ok(saved)
    }

    pub fn update_metadata(
        &self,
        id: impl AsRef<str>,
        updates: MetadataUpdate,
    ) -> Result<KeyRecord, String> {
        let id = id.as_ref();
        let mut records = self.list()?;
        let record = records
            .iter_mut()
            .find(|item| item.id == id)
            .ok_or_else(|| "Key not found.".to_string())?;

        if let Some(label) = updates.label {
            record.label = {
                let label = trim(label);
                if label.is_empty() {
                    "Untitled key".to_string()
                } else {
                    label
                }
            };
        }
        if let Some(base_url) = updates.base_url {
            let next_base_url = normalize_or_default(base_url)?;
            if next_base_url != record.base_url {
                record.available = false;
                record.models = Vec::new();
                record.model_catalog_checked_at.clear();
                record.model = String::new();
                record.supported_clients = Vec::new();
                record.client_support_probes = Vec::new();
                record.client_messages = HashMap::new();
                record.client_support_checked_at = String::new();
                record.validation_message = "Base URL changed. Check the key again.".to_string();
            }
            record.base_url = next_base_url;
        }
        if let Some(model) = updates.model {
            let next_model = trim(model);
            if next_model != record.model {
                record.available = false;
                record.supported_clients = Vec::new();
                record.client_support_probes = Vec::new();
                record.client_messages = HashMap::new();
                record.client_support_checked_at = String::new();
                record.validation_message = "Model changed. Check the key again.".to_string();
            }
            record.model = next_model;
        }
        if let Some(models) = updates.models {
            record.models = unique_strings(models);
        }
        if let Some(checked_at) = updates.model_catalog_checked_at {
            record.model_catalog_checked_at = trim(checked_at);
        }
        if let Some(available) = updates.available {
            record.available = available;
        }
        if let Some(status_code) = updates.status_code {
            record.status_code = status_code;
        }
        if let Some(message) = updates.validation_message {
            record.validation_message = trim(message);
        }
        if let Some(supported_clients) = updates.supported_clients {
            record.supported_clients = normalize_supported_clients(supported_clients);
        }
        if let Some(client_support_probes) = updates.client_support_probes {
            record.client_support_probes = unique_strings(client_support_probes);
        }
        if let Some(client_messages) = updates.client_messages {
            record.client_messages = clean_client_messages(client_messages);
        }
        if let Some(client_support_checked_at) = updates.client_support_checked_at {
            record.client_support_checked_at = trim(client_support_checked_at);
        }
        if let Some(last_validated_at) = updates.last_validated_at {
            record.last_validated_at = last_validated_at;
        }
        record.updated_at = now_iso();
        let record = record.clone();
        self.save_list(records)?;
        Ok(record)
    }

    pub fn update_name(
        &self,
        id: impl AsRef<str>,
        label: impl AsRef<str>,
    ) -> Result<KeyRecord, String> {
        self.update_metadata(
            id,
            MetadataUpdate {
                label: Some(label.as_ref().to_string()),
                ..MetadataUpdate::default()
            },
        )
    }

    pub fn remove(&self, id: impl AsRef<str>) -> Result<(), String> {
        let id = id.as_ref();
        let records = self
            .list()?
            .into_iter()
            .filter(|item| item.id != id)
            .collect::<Vec<_>>();
        let mut secrets = self.secrets()?;
        secrets.secrets.remove(id);
        self.save_secrets(&secrets)?;
        self.save_list(records)
    }

    pub fn secret(&self, id: impl AsRef<str>) -> Result<String, String> {
        let id = id.as_ref();
        let secrets = self.secrets()?;
        let payload = secrets
            .secrets
            .get(id)
            .ok_or_else(|| "Secret was not found.".to_string())?;
        self.reveal(payload)
    }

    /// Replace the stored secret for an existing key and refresh its masked
    /// representation. Used when editing a key's API key in place.
    pub fn set_secret(&self, id: impl AsRef<str>, api_key: impl AsRef<str>) -> Result<(), String> {
        let id = id.as_ref();
        let api_key = trim(api_key);
        if api_key.is_empty() {
            return Err("API key is required.".to_string());
        }
        let mut records = self.list()?;
        let record = records
            .iter_mut()
            .find(|item| item.id == id)
            .ok_or_else(|| "Key not found.".to_string())?;
        record.masked_key = mask_key(&api_key);
        record.models.clear();
        record.model_catalog_checked_at.clear();
        record.supported_clients = Vec::new();
        record.client_support_probes = Vec::new();
        record.client_messages = HashMap::new();
        record.client_support_checked_at = String::new();
        record.updated_at = now_iso();

        let mut secrets = self.secrets()?;
        secrets
            .secrets
            .insert(id.to_string(), self.protect(&api_key));
        self.save_secrets(&secrets)?;
        self.save_list(records)
    }

    pub fn mark_model_listing(
        &self,
        id: impl AsRef<str>,
        result: &ValidationResult,
    ) -> Result<KeyRecord, String> {
        if !result.valid {
            return Err("Only a successful model listing can be saved.".to_string());
        }
        let timestamp = now_iso();
        self.update_metadata(id, MetadataUpdate {
            models: Some(result.models.clone()),
            model_catalog_checked_at: Some(timestamp.clone()),
            available: Some(true),
            status_code: Some(result.status_code),
            validation_message: Some(format!("Key accepted by the models endpoint. {} models returned; client inference was not rechecked.", result.models.len())),
            last_validated_at: Some(timestamp),
            // A catalog check neither grants new client support nor removes a
            // previous client probe for the same credentials and model.
            ..MetadataUpdate::default()
        })
    }

    pub fn mark_validation(
        &self,
        id: impl AsRef<str>,
        result: &ValidationResult,
    ) -> Result<KeyRecord, String> {
        let timestamp = now_iso();
        self.update_metadata(
            id,
            MetadataUpdate {
                available: Some(result.valid || !result.supported_clients.is_empty()),
                status_code: Some(result.status_code),
                validation_message: Some(result.message.clone()),
                // Preserve previously stored models when this check did not fetch
                // a list (e.g. the real /responses probe only tests availability).
                models: if result.models.is_empty() {
                    None
                } else {
                    Some(result.models.clone())
                },
                model: if result.model.is_empty() {
                    None
                } else {
                    Some(result.model.clone())
                },
                supported_clients: Some(result.supported_clients.clone()),
                client_support_probes: Some(result.client_support_probes.clone()),
                client_messages: Some(result.client_messages.clone()),
                client_support_checked_at: Some(timestamp.clone()),
                last_validated_at: Some(timestamp),
                ..MetadataUpdate::default()
            },
        )
    }

    /// Produce a portable, self-contained bundle of every stored key, including
    /// the plaintext API key so it can be restored on another machine.
    pub fn export_bundle(&self) -> Result<ExportBundle, String> {
        let records = self.list()?;
        let secrets = self.secrets()?;
        let mut items = Vec::new();
        for record in &records {
            // Skip keys whose secret can no longer be revealed rather than failing
            // the whole export.
            let api_key = match secrets.secrets.get(&record.id) {
                Some(payload) => match self.reveal(payload) {
                    Ok(secret) => secret,
                    Err(_) => continue,
                },
                None => continue,
            };
            items.push(ExportedKey {
                label: record.label.clone(),
                base_url: record.base_url.clone(),
                api_key,
                model: record.model.clone(),
                models: record.models.clone(),
                supported_clients: record.supported_clients.clone(),
                client_support_probes: record.client_support_probes.clone(),
                client_messages: record.client_messages.clone(),
                client_support_checked_at: record.client_support_checked_at.clone(),
            });
        }
        Ok(ExportBundle {
            kind: EXPORT_KIND.to_string(),
            version: 1,
            exported_at: now_iso(),
            keys: items,
        })
    }

    /// Import keys from a previously exported bundle. Entries whose API key plus
    /// base URL already exist are skipped. Returns how many were added and skipped.
    pub fn import_bundle(&self, bundle: ExportBundle) -> Result<ImportSummary, String> {
        if bundle.kind != EXPORT_KIND {
            return Err("Unrecognized file. This is not a Keydock export.".to_string());
        }

        let mut records = self.list()?;
        let mut secrets = self.secrets()?;

        // Build a set of existing (api_key, base_url) pairs to de-duplicate.
        let mut existing: std::collections::HashSet<(String, String)> = records
            .iter()
            .filter_map(|record| {
                secrets
                    .secrets
                    .get(&record.id)
                    .and_then(|payload| self.reveal(payload).ok())
                    .map(|secret| {
                        (
                            secret,
                            normalize_or_default(&record.base_url).unwrap_or_default(),
                        )
                    })
            })
            .collect();

        let mut added = 0usize;
        let mut skipped = 0usize;
        let timestamp = now_iso();

        for item in bundle.keys {
            let api_key = trim(&item.api_key);
            if api_key.is_empty() {
                skipped += 1;
                continue;
            }
            let base_url = normalize_or_default(&item.base_url)?;
            if !existing.insert((api_key.clone(), base_url.clone())) {
                skipped += 1;
                continue;
            }

            let models = unique_strings(item.models.clone());
            let selected_model = if !trim(&item.model).is_empty() {
                trim(&item.model)
            } else {
                models.first().cloned().unwrap_or_default()
            };
            let id = Uuid::new_v4().to_string();
            records.push(KeyRecord {
                id: id.clone(),
                label: {
                    let label = trim(&item.label);
                    if label.is_empty() {
                        "Imported key".to_string()
                    } else {
                        label
                    }
                },
                base_url: base_url.clone(),
                masked_key: mask_key(&api_key),
                model: selected_model,
                models,
                model_catalog_checked_at: String::new(),
                supported_clients: normalize_supported_clients(item.supported_clients),
                client_support_probes: unique_strings(item.client_support_probes),
                client_messages: clean_client_messages(item.client_messages),
                active_clients: Vec::new(),
                running_clients: Vec::new(),
                client_support_checked_at: trim(item.client_support_checked_at),
                available: false,
                status_code: 0,
                validation_message: "Imported. Check the key to verify it.".to_string(),
                active: false,
                source: "imported".to_string(),
                last_validated_at: String::new(),
                created_at: timestamp.clone(),
                updated_at: timestamp.clone(),
            });
            secrets.secrets.insert(id, self.protect(&api_key));
            added += 1;
        }

        self.save_secrets(&secrets)?;
        self.save_list(records)?;
        Ok(ImportSummary { added, skipped })
    }

    pub fn mark_active(&self, id: impl AsRef<str>) -> Result<Vec<KeyRecord>, String> {
        let id = id.as_ref();
        let timestamp = now_iso();
        let mut records = self.list()?;
        for record in &mut records {
            record.active = record.id == id;
            record.updated_at = timestamp.clone();
        }
        self.save_list(records.clone())?;
        Ok(records)
    }
}

pub fn default_data_dir() -> PathBuf {
    if let Ok(path) = std::env::var("CKM_STORE_DIR") {
        if !trim(&path).is_empty() {
            return PathBuf::from(path);
        }
    }
    dirs::data_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(std::env::temp_dir)
        .join(APP_NAME)
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn default_supported_clients() -> Vec<String> {
    Vec::new()
}

fn clean_client_messages(messages: HashMap<String, String>) -> HashMap<String, String> {
    messages
        .into_iter()
        .filter_map(|(client, message)| {
            let client = trim(client).to_ascii_lowercase();
            if !matches!(client.as_str(), "codex" | "openclaw" | "hermes") {
                return None;
            }
            let message = trim(message);
            if message.is_empty() {
                None
            } else {
                Some((client, message))
            }
        })
        .collect()
}

fn mark_codex_configured(record: &mut KeyRecord, timestamp: &str) {
    if record.supported_clients.is_empty() && record.model_catalog_checked_at.is_empty() {
        record.available = false;
        record.status_code = 0;
        record.last_validated_at = String::new();
    }
    if record.validation_message.is_empty()
        || record
            .validation_message
            .contains("No supported client detected")
        || record.validation_message.contains("Check the key again")
        || record
            .validation_message
            .contains("Imported from Codex config")
    {
        record.validation_message = "Codex is configured to use this key.".to_string();
    }
    record.updated_at = timestamp.to_string();
}

fn ensure_parent(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn read_json<T>(path: &Path) -> Result<T, String>
where
    T: for<'de> Deserialize<'de> + Default,
{
    match fs::read_to_string(path) {
        Ok(content) => serde_json::from_str(&content).map_err(|error| error.to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(T::default()),
        Err(error) => Err(error.to_string()),
    }
}

fn write_json<T>(path: &Path, value: &T) -> Result<(), String>
where
    T: Serialize,
{
    ensure_parent(path)?;
    let content = serde_json::to_string_pretty(value).map_err(|error| error.to_string())?;
    fs::write(path, format!("{content}\n")).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stores_secret_outside_metadata() {
        let dir = std::env::temp_dir().join(format!("keydock-store-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let mut validation =
            ValidationResult::ok("ok", vec!["gpt-a".to_string(), "gpt-b".to_string()]);
        validation.supported_clients = vec!["codex".to_string()];
        validation.client_support_probes = vec!["codex:responses".to_string()];
        let record = store
            .add(
                "Work",
                "https://api.example.com/v1",
                "sk-test-1234567890",
                &validation,
            )
            .unwrap();
        assert_eq!(store.secret(&record.id).unwrap(), "sk-test-1234567890");
        assert_eq!(record.supported_clients, vec!["codex"]);
        assert_eq!(record.client_support_probes, vec!["codex:responses"]);
        assert!(!record.client_support_checked_at.is_empty());
        let metadata = fs::read_to_string(dir.join("keys.json")).unwrap();
        assert!(!metadata.contains("sk-test-1234567890"));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn exports_and_reimports_with_dedup() {
        let src_dir = std::env::temp_dir().join(format!("keydock-export-{}", Uuid::new_v4()));
        let src = KeydockStore::new(&src_dir);
        let mut work_validation = ValidationResult::ok("ok", vec!["gpt-a".to_string()]);
        work_validation.supported_clients = vec![
            "codex".to_string(),
            "openclaw".to_string(),
            "hermes".to_string(),
        ];
        src.add(
            "Work",
            "https://api.example.com/v1",
            "sk-aaa-1111111111",
            &work_validation,
        )
        .unwrap();
        src.add(
            "Home",
            "https://api.example.org/v1",
            "sk-bbb-2222222222",
            &ValidationResult::ok("ok", vec![]),
        )
        .unwrap();

        let bundle = src.export_bundle().unwrap();
        assert_eq!(bundle.kind, EXPORT_KIND);
        assert_eq!(bundle.keys.len(), 2);
        // Plaintext keys are present so they can be restored elsewhere.
        assert!(bundle.keys.iter().any(|k| k.api_key == "sk-aaa-1111111111"));
        let exported_work = bundle.keys.iter().find(|k| k.label == "Work").unwrap();
        assert_eq!(
            exported_work.supported_clients,
            vec!["codex", "openclaw", "hermes"]
        );
        assert!(!exported_work.client_support_checked_at.is_empty());

        // Round-trip through JSON like the command layer does.
        let json = serde_json::to_string(&bundle).unwrap();
        let parsed: ExportBundle = serde_json::from_str(&json).unwrap();

        let dst_dir = std::env::temp_dir().join(format!("keydock-import-{}", Uuid::new_v4()));
        let dst = KeydockStore::new(&dst_dir);
        let first = dst.import_bundle(parsed.clone()).unwrap();
        assert_eq!(first.added, 2);
        assert_eq!(first.skipped, 0);
        // Importing the same bundle again adds nothing (deduplicated).
        let second = dst.import_bundle(parsed).unwrap();
        assert_eq!(second.added, 0);
        assert_eq!(second.skipped, 2);

        let restored = dst.list().unwrap();
        let work = restored.iter().find(|r| r.label == "Work").unwrap();
        assert_eq!(dst.secret(&work.id).unwrap(), "sk-aaa-1111111111");
        assert_eq!(work.supported_clients, vec!["codex", "openclaw", "hermes"]);
        assert!(!work.client_support_checked_at.is_empty());

        let _ = fs::remove_dir_all(src_dir);
        let _ = fs::remove_dir_all(dst_dir);
    }

    #[test]
    fn does_not_infer_supported_clients_without_probe() {
        let dir = std::env::temp_dir().join(format!("keydock-unchecked-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let record = store
            .add(
                "Unchecked",
                "https://api.example.com/v1",
                "sk-unchecked-111111",
                &ValidationResult::ok("ok", vec!["gpt-a".to_string()]),
            )
            .unwrap();
        assert!(record.supported_clients.is_empty());
        assert!(record.client_support_checked_at.is_empty());
        let listed = store.list().unwrap();
        assert!(listed[0].supported_clients.is_empty());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn mark_active_does_not_mark_unverified_key_as_validated() {
        let dir = std::env::temp_dir().join(format!("keydock-active-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let record = store
            .add(
                "Unchecked",
                "https://api.example.com/v1",
                "sk-unchecked-111111",
                &ValidationResult::ok("ok", vec!["gpt-a".to_string()]),
            )
            .unwrap();
        store
            .update_metadata(
                &record.id,
                MetadataUpdate {
                    available: Some(false),
                    supported_clients: Some(Vec::new()),
                    client_support_checked_at: Some(String::new()),
                    last_validated_at: Some(String::new()),
                    validation_message: Some("Configured locally.".to_string()),
                    ..MetadataUpdate::default()
                },
            )
            .unwrap();

        store.mark_active(&record.id).unwrap();
        let listed = store.list().unwrap();
        let active = listed.iter().find(|item| item.id == record.id).unwrap();

        assert!(active.active);
        assert!(!active.available);
        assert!(active.supported_clients.is_empty());
        assert!(active.client_support_checked_at.is_empty());
        assert!(active.last_validated_at.is_empty());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn codex_sync_preserves_the_provider_catalog_and_its_key_validation() {
        let dir = std::env::temp_dir().join(format!("keydock-catalog-sync-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let mut initial = ValidationResult::ok("Saved.", vec![]);
        initial.model = "gpt-a".to_string();
        let record = store
            .add(
                "Catalog",
                "https://provider.test/v1",
                "sk-catalog-test",
                &initial,
            )
            .unwrap();
        let mut profile = crate::codex::read_codex_profile(Some(dir.join("unused-codex-home")));
        profile.configured = true;
        profile.api_key = "sk-catalog-test".to_string();
        profile.base_url = "https://provider.test/v1".to_string();
        profile.model = "gpt-a".to_string();
        profile.models = vec!["gpt-cache-only".to_string()];
        profile.message.clear();
        for catalog in [vec!["gpt-a".to_string()], vec![]] {
            let checked = store
                .mark_model_listing(
                    &record.id,
                    &ValidationResult::ok("Models loaded.", catalog.clone()),
                )
                .unwrap();
            let synced = store.upsert_codex_profile(&profile).unwrap().unwrap();
            assert_eq!(synced.models, catalog);
            assert_eq!(
                synced.model_catalog_checked_at,
                checked.model_catalog_checked_at
            );
            assert!(!synced.model_catalog_checked_at.is_empty());
            assert_eq!(synced.last_validated_at, checked.last_validated_at);
            assert!(synced.available);
            assert!(synced.supported_clients.is_empty());
            assert!(synced.client_support_probes.is_empty());
        }
        let changed = store
            .update_metadata(
                &record.id,
                MetadataUpdate {
                    base_url: Some("https://different-provider.test/v1".to_string()),
                    ..MetadataUpdate::default()
                },
            )
            .unwrap();
        assert!(changed.model_catalog_checked_at.is_empty());
        store
            .mark_model_listing(
                &record.id,
                &ValidationResult::ok("Models loaded.", vec!["gpt-b".to_string()]),
            )
            .unwrap();
        store.set_secret(&record.id, "sk-new-catalog-key").unwrap();
        let changed = store
            .list()
            .unwrap()
            .into_iter()
            .find(|item| item.id == record.id)
            .unwrap();
        assert!(changed.models.is_empty());
        assert!(changed.model_catalog_checked_at.is_empty());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn model_listing_preserves_existing_client_verification() {
        let dir = std::env::temp_dir().join(format!("keydock-model-listing-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let mut validation = ValidationResult::ok("Codex verified.", vec!["gpt-a".to_string()]);
        validation.model = "gpt-a".to_string();
        validation.supported_clients = vec!["codex".to_string()];
        validation.client_support_probes = vec!["codex:cli_exec".to_string()];
        validation.client_messages.insert(
            "codex".to_string(),
            "Native inference completed.".to_string(),
        );
        let record = store
            .add(
                "Catalog",
                "https://provider.test/v1",
                "sk-test-only",
                &validation,
            )
            .unwrap();
        let listing = ValidationResult::ok(
            "Models loaded.",
            vec!["gpt-a".to_string(), "gpt-b".to_string()],
        );
        let updated = store.mark_model_listing(&record.id, &listing).unwrap();
        assert_eq!(updated.models, listing.models);
        assert_eq!(updated.model, "gpt-a");
        assert_eq!(updated.supported_clients, record.supported_clients);
        assert_eq!(updated.client_support_probes, record.client_support_probes);
        assert_eq!(updated.client_messages, record.client_messages);
        assert_eq!(
            updated.client_support_checked_at,
            record.client_support_checked_at
        );
        assert!(updated.available);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn model_listing_does_not_grant_client_support_and_clears_an_empty_catalog() {
        let dir = std::env::temp_dir().join(format!("keydock-empty-models-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let record = store
            .add(
                "Catalog",
                "https://provider.test/v1",
                "sk-test-only",
                &ValidationResult::ok("Saved.", vec!["old-model".to_string()]),
            )
            .unwrap();
        let updated = store
            .mark_model_listing(&record.id, &ValidationResult::ok("No models.", vec![]))
            .unwrap();
        assert!(updated.models.is_empty());
        assert!(updated.available);
        assert!(updated.supported_clients.is_empty());
        assert!(updated.client_support_probes.is_empty());
        assert!(updated.client_messages.is_empty());
        assert!(updated.client_support_checked_at.is_empty());
        assert!(store
            .mark_model_listing(
                &record.id,
                &ValidationResult::fail(401, "Invalid key", vec![])
            )
            .is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn failed_client_check_keeps_key_available_when_other_clients_remain() {
        let dir = std::env::temp_dir().join(format!("keydock-partial-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let mut validation = ValidationResult::ok("Supported clients: OpenClaw.", vec![]);
        validation.supported_clients = vec!["openclaw".to_string()];
        validation.client_support_probes = vec!["openclaw:chat_completions".to_string()];
        let record = store
            .add(
                "Partial",
                "https://api.example.com/v1",
                "sk-partial-111111",
                &validation,
            )
            .unwrap();

        let mut failed_codex =
            ValidationResult::fail(404, "Codex support could not be confirmed.", vec![]);
        failed_codex.supported_clients = vec!["openclaw".to_string()];
        failed_codex.client_support_probes = vec!["openclaw:chat_completions".to_string()];
        let updated = store.mark_validation(&record.id, &failed_codex).unwrap();

        assert!(updated.available);
        assert_eq!(updated.supported_clients, vec!["openclaw"]);
        assert_eq!(
            updated.validation_message,
            "Codex support could not be confirmed."
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn marks_codex_profile_as_configured_without_marking_available() {
        let dir = std::env::temp_dir().join(format!("keydock-codex-profile-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let profile = CodexProfile {
            directory: String::new(),
            config_path: String::new(),
            auth_path: String::new(),
            has_directory: true,
            has_config: true,
            has_auth: true,
            configured: true,
            label: "Codex OpenAI".to_string(),
            provider_name: "OpenAI".to_string(),
            base_url: "https://new.sharedchat.cc/codex".to_string(),
            has_provider_base_url: true,
            model: "gpt-5.5".to_string(),
            models: vec![],
            masked_key: "sk-test...1234".to_string(),
            message: String::new(),
            api_key: "sk-profile-1111111111".to_string(),
        };

        let record = store.upsert_codex_profile(&profile).unwrap().unwrap();

        assert!(record.active);
        assert!(!record.available);
        assert_eq!(record.status_code, 0);
        assert!(record.supported_clients.is_empty());
        assert!(record.client_support_probes.is_empty());
        assert!(record.client_support_checked_at.is_empty());
        assert!(record.last_validated_at.is_empty());
        assert_eq!(
            record.validation_message,
            "Codex is configured to use this key."
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn codex_profile_sync_preserves_real_validation_state() {
        let dir =
            std::env::temp_dir().join(format!("keydock-codex-profile-verified-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let mut validation = ValidationResult::ok("Supported clients: Codex.", vec![]);
        validation.model = "gpt-5.5".to_string();
        validation.supported_clients = vec!["codex".to_string()];
        validation.client_support_probes = vec!["codex:responses".to_string()];
        let saved = store
            .add(
                "Verified",
                "https://new.sharedchat.cc/codex",
                "sk-profile-1111111111",
                &validation,
            )
            .unwrap();
        let profile = CodexProfile {
            directory: String::new(),
            config_path: String::new(),
            auth_path: String::new(),
            has_directory: true,
            has_config: true,
            has_auth: true,
            configured: true,
            label: "Codex OpenAI".to_string(),
            provider_name: "OpenAI".to_string(),
            base_url: "https://new.sharedchat.cc/codex".to_string(),
            has_provider_base_url: true,
            model: "gpt-5.5".to_string(),
            models: vec![],
            masked_key: "sk-test...1234".to_string(),
            message: String::new(),
            api_key: "sk-profile-1111111111".to_string(),
        };

        let record = store.upsert_codex_profile(&profile).unwrap().unwrap();

        assert_eq!(record.id, saved.id);
        assert!(record.active);
        assert!(record.available);
        assert_eq!(record.status_code, 200);
        assert_eq!(record.supported_clients, vec!["codex"]);
        assert_eq!(record.client_support_probes, vec!["codex:responses"]);
        assert!(!record.client_support_checked_at.is_empty());
        assert!(!record.last_validated_at.is_empty());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn codex_profile_with_new_secret_creates_record_instead_of_overwriting_old_import() {
        let dir =
            std::env::temp_dir().join(format!("keydock-codex-profile-new-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let first_profile = CodexProfile {
            directory: String::new(),
            config_path: String::new(),
            auth_path: String::new(),
            has_directory: true,
            has_config: true,
            has_auth: true,
            configured: true,
            label: "Old Local Config".to_string(),
            provider_name: "OpenAI".to_string(),
            base_url: "https://old.example/v1".to_string(),
            has_provider_base_url: true,
            model: "old-model".to_string(),
            models: vec![],
            masked_key: "sk-old...1111".to_string(),
            message: String::new(),
            api_key: "sk-old-1111111111".to_string(),
        };
        let first = store.upsert_codex_profile(&first_profile).unwrap().unwrap();

        let second_profile = CodexProfile {
            label: "New Local Config".to_string(),
            base_url: "https://new.example/v1".to_string(),
            model: "new-model".to_string(),
            masked_key: "sk-new...2222".to_string(),
            api_key: "sk-new-2222222222".to_string(),
            ..first_profile.clone()
        };
        let second = store
            .upsert_codex_profile(&second_profile)
            .unwrap()
            .unwrap();

        assert_ne!(first.id, second.id);
        let records = store.list().unwrap();
        assert_eq!(records.len(), 2);
        let old = records.iter().find(|record| record.id == first.id).unwrap();
        let new = records
            .iter()
            .find(|record| record.id == second.id)
            .unwrap();
        assert_eq!(old.label, "Old Local Config");
        assert_eq!(old.base_url, "https://old.example/v1");
        assert_eq!(old.model, "old-model");
        assert!(!old.active);
        assert_eq!(store.secret(&old.id).unwrap(), "sk-old-1111111111");
        assert_eq!(new.label, "New Local Config");
        assert_eq!(new.base_url, "https://new.example/v1");
        assert_eq!(new.model, "new-model");
        assert!(new.active);
        assert_eq!(store.secret(&new.id).unwrap(), "sk-new-2222222222");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn codex_profile_new_secret_does_not_match_by_masked_key_and_base_url() {
        let dir =
            std::env::temp_dir().join(format!("keydock-codex-profile-mask-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let first_profile = CodexProfile {
            directory: String::new(),
            config_path: String::new(),
            auth_path: String::new(),
            has_directory: true,
            has_config: true,
            has_auth: true,
            configured: true,
            label: "Masked Old".to_string(),
            provider_name: "OpenAI".to_string(),
            base_url: "https://same.example/v1".to_string(),
            has_provider_base_url: true,
            model: "old-model".to_string(),
            models: vec![],
            masked_key: String::new(),
            message: String::new(),
            api_key: "sk-same-prefix-1111".to_string(),
        };
        let first = store.upsert_codex_profile(&first_profile).unwrap().unwrap();

        let second_profile = CodexProfile {
            label: "Masked New".to_string(),
            model: "new-model".to_string(),
            api_key: "sk-same-other-1111".to_string(),
            ..first_profile.clone()
        };
        let second = store
            .upsert_codex_profile(&second_profile)
            .unwrap()
            .unwrap();

        assert_ne!(first.id, second.id);
        let records = store.list().unwrap();
        assert_eq!(records.len(), 2);
        let old = records.iter().find(|record| record.id == first.id).unwrap();
        let new = records
            .iter()
            .find(|record| record.id == second.id)
            .unwrap();
        assert_eq!(old.label, "Masked Old");
        assert_eq!(old.model, "old-model");
        assert!(!old.active);
        assert_eq!(store.secret(&old.id).unwrap(), "sk-same-prefix-1111");
        assert_eq!(new.label, "Masked New");
        assert_eq!(new.base_url, "https://same.example/v1");
        assert_eq!(new.model, "new-model");
        assert!(new.active);
        assert_eq!(store.secret(&new.id).unwrap(), "sk-same-other-1111");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn rejects_foreign_import_payload() {
        let dir = std::env::temp_dir().join(format!("keydock-foreign-{}", Uuid::new_v4()));
        let store = KeydockStore::new(&dir);
        let bundle = ExportBundle {
            kind: "something-else".to_string(),
            version: 1,
            exported_at: String::new(),
            keys: vec![],
        };
        assert!(store.import_bundle(bundle).is_err());
        let _ = fs::remove_dir_all(dir);
    }
}
