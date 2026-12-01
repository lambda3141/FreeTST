use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

struct StartupFile(Mutex<Option<String>>);

#[tauri::command]
fn get_startup_file(state: State<StartupFile>) -> Option<String> {
    let mut guard = state.0.lock().ok()?;
    guard.take()
}

fn find_cli_tst_arg() -> Option<String> {
    for arg in std::env::args().skip(1) {
        if arg.starts_with('-') {
            continue;
        }
        let path = PathBuf::from(&arg);
        if path.exists() {
            if let Ok(canon) = path.canonicalize() {
                let s = canon.to_string_lossy().to_string();
                return Some(s.strip_prefix(r"\\?\").unwrap_or(&s).to_string());
            }
            return Some(arg);
        }
    }
    None
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_file = find_cli_tst_arg();

    tauri::Builder::default()
        .manage(StartupFile(Mutex::new(initial_file)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![get_startup_file])
        .run(tauri::generate_context!())
        .expect("error while running FreeTST");
}
