mod cli;
mod codex;
mod commands;
mod store;
mod updates;
mod validate;

pub const APP_NAME: &str = "Keydock for Codex";
pub const DEFAULT_BASE_URL: &str = "https://api.openai.com/v1";
pub const DEFAULT_CODEX_PROFILE_LABEL: &str = "Codex CLI";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            updates::app_version,
            updates::check_for_update,
            updates::open_update_page,
            commands::list_keys,
            commands::test_draft_key,
            commands::fetch_key_models,
            commands::add_key,
            commands::update_name,
            commands::export_keys,
            commands::import_keys,
            commands::update_metadata,
            commands::delete_key,
            commands::validate_key_cmd,
            commands::validate_key_client_cmd,
            commands::validate_all_key_clients_cmd,
            commands::switch_key,
            commands::switch_key_client,
            commands::diagnostics,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
