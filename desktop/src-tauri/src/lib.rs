mod agents;
mod ai;
mod claude;
mod codex;
mod files;
mod keys;
mod lenzo;
mod model;
mod proc;
mod term;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(files::Root::default())
        .manage(claude::Sessions::default())
        .manage(codex::Sessions::default())
        .manage(term::Terms::default())
        .invoke_handler(tauri::generate_handler![
            files::set_root,
            files::list_dir,
            files::read_file,
            files::write_file,
            files::create_dir,
            agents::agent_status,
            ai::ai_suggest,
            keys::key_present,
            keys::key_save,
            keys::key_delete,
            keys::key_test,
            claude::chat_start,
            claude::chat_send,
            claude::chat_stop,
            codex::codex_start,
            codex::codex_send,
            codex::codex_stop,
            lenzo::lenzo_connected,
            lenzo::lenzo_connect,
            lenzo::lenzo_disconnect,
            term::term_start,
            term::term_write,
            term::term_resize,
            term::term_stop,
        ])
        .run(tauri::generate_context!())
        .expect("Lenzo Desktop konnte nicht starten");
}
