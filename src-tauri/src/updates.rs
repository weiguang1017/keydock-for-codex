use reqwest::Client;
use semver::Version;
use serde::{Deserialize, Serialize};
use std::{process::Command, time::Duration};

const REPOSITORY: &str = "weiguang1017/keydock-for-codex";

#[derive(Deserialize)]
struct Release {
    tag_name: String,
}

#[derive(Deserialize)]
struct Comparison {
    total_commits: usize,
    commits: Vec<Commit>,
}

#[derive(Deserialize)]
struct Commit {
    commit: CommitMessage,
}

#[derive(Deserialize)]
struct CommitMessage {
    message: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    tag: String,
    commits: Vec<String>,
    total_commits: Option<usize>,
}

fn tag_version(tag: &str) -> Result<Version, String> {
    tag.strip_prefix('v')
        .and_then(|v| Version::parse(v).ok())
        .ok_or_else(|| "Invalid release tag".to_string())
}

#[tauri::command]
pub fn app_version(app: tauri::AppHandle) -> String {
    format!("v{}", app.package_info().version)
}

#[tauri::command]
pub async fn check_for_update(app: tauri::AppHandle) -> Result<Option<Update>, String> {
    let current = &app.package_info().version;
    let api = format!("https://api.github.com/repos/{REPOSITORY}");
    let client = Client::builder()
        .user_agent(format!("Keydock/{current}"))
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|error| error.to_string())?;
    let release: Release = github_json(&client, &format!("{api}/releases/latest"))
        .await
        .map_err(|e| e.to_string())?;
    if !tag_version(&release.tag_name)?
        .cmp_precedence(current)
        .is_gt()
    {
        return Ok(None);
    }
    // Without pagination GitHub returns the most recent 250 commits and the full count.
    let url = format!("{api}/compare/v{current}...{}", release.tag_name);
    let comparison = github_json::<Comparison>(&client, &url).await.ok();
    let total_commits = comparison.as_ref().map(|diff| diff.total_commits);
    let commits = comparison
        .into_iter()
        .flat_map(|diff| diff.commits)
        .rev()
        .filter_map(|entry| entry.commit.message.lines().next().map(str::to_owned))
        .collect();
    Ok(Some(Update {
        tag: release.tag_name,
        commits,
        total_commits,
    }))
}

async fn github_json<T: serde::de::DeserializeOwned>(
    client: &Client,
    url: &str,
) -> Result<T, reqwest::Error> {
    client
        .get(url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdatePage {
    Release,
    Compare,
}

#[tauri::command]
pub async fn open_update_page(
    app: tauri::AppHandle,
    tag: String,
    page: UpdatePage,
) -> Result<(), String> {
    tag_version(&tag)?;
    let root = format!("https://github.com/{REPOSITORY}");
    let url = match page {
        UpdatePage::Release => format!("{root}/releases/tag/{tag}"),
        UpdatePage::Compare => format!("{root}/compare/{}...{tag}", app_version(app)),
    };
    #[cfg(target_os = "macos")]
    let mut command = Command::new("open");
    #[cfg(target_os = "windows")]
    let mut command = {
        use std::os::windows::process::CommandExt;
        let mut cmd = Command::new("rundll32.exe");
        cmd.arg("url.dll,FileProtocolHandler")
            .creation_flags(0x08000000);
        cmd
    };
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let mut command = Command::new("xdg-open");
    tauri::async_runtime::spawn_blocking(move || {
        let status = command.arg(url).status().map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err(format!("Browser launch failed ({status})"))
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn release_precedence() {
        let current = Version::parse("1.2.9").unwrap();
        for tag in ["v1.2.9", "v1.2.9+build", "v1.2.9-rc.1", "v1.1.20"] {
            assert!(!tag_version(tag).unwrap().cmp_precedence(&current).is_gt());
        }
        assert!(tag_version("v1.2.10")
            .unwrap()
            .cmp_precedence(&current)
            .is_gt());
        assert!(tag_version("v1.3.0/other").is_err());
    }
}
