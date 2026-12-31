mod acp;
mod handover;
mod agents;
mod ai;
mod calendar;
mod browser;
mod chats;
mod claude;
mod codex;
mod copies;
mod dictate;
mod drafts;
mod pick;
mod pdf;
mod preview;
mod net;
mod files;
mod git;
mod glass;
mod github;
mod keys;
mod llm;
mod manage;
mod mcp;
mod oauth;
mod model;
mod proc;
mod reader;
mod skills;
mod browsectl;
mod shot;
mod tester;
mod routine;
mod wiki;
mod pairing;
mod telegram;
mod outbox;
mod phone;
mod push;
mod term;
mod discord;
mod slack;
mod power;
mod workspace;
mod wstools;
mod wissen_tools;
mod obsidian;
mod lang;
mod board;

/// Werkzeug-Modus für Claude Code: «lenzo-desktop --mcp google|microsoft|browser|wissen|obsidian» (ohne Fenster)
pub fn mcp_stdio(provider: &str) {
    match provider { "browser" => browsectl::run_stdio(browsectl::tools), "tester" => browsectl::run_stdio(tester::tools), "wissen" => wissen_tools::run_stdio(), "obsidian" => obsidian::run_stdio(), p => wstools::run_stdio(p) }
}

/// Hilfsprozess für ein Bild der Seite fürs Handy (phone.rs)
#[cfg(target_os = "linux")]
pub use phone::shot_process;

pub fn run() {
    let builder = tauri::Builder::default();
    // Nur eine Lenzo pro Rechner: ein zweiter Start holt das offene Fenster nach vorne, sonst fragen zwei Kopien
    // gleichzeitig Telegram, Discord und Slack ab und überschreiben sich beim Geräte-Sync.
    // Nicht im Dev-Build (cargo tauri dev), damit man an Lenzo arbeiten kann, während die installierte Lenzo läuft.
    #[cfg(not(debug_assertions))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(w) = tauri::Manager::get_webview_window(app, "main") { let _ = w.unminimize(); let _ = w.show(); let _ = w.set_focus(); }
    }));
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(files::Root::default())
        .manage(dictate::Dictate::default())
        .manage(claude::Sessions::default())
        .manage(codex::Sessions::default())
        .manage(acp::Sessions::default())
        .manage(term::Terms::default())
        .manage(telegram::Bot::default())
        .manage(discord::Bot::default())
        .manage(slack::Bot::default())
        .manage(power::Awake::default())
        .manage(preview::Preview::default())
        .manage(tester::Tester::default())
        .manage(net::Watch::default())
        // Lädt die Oberfläche neu (Sprache gewechselt, Absturzschutz), kennt sie die laufenden Agenten und Terminals nicht mehr.
        // Ohne das arbeiteten sie unsichtbar weiter. Der Chat zeigt danach «Unterbrochen».
        .on_page_load(|w, p| if w.label() == "main" && p.event() == tauri::webview::PageLoadEvent::Started {
            use tauri::Manager;
            claude::stop_all(&w.state::<claude::Sessions>());
            codex::stop_all(&w.state::<codex::Sessions>());
            acp::stop_all(&w.state::<acp::Sessions>());
            term::stop_all(&w.state::<term::Terms>());
            // Sonst nähme das Mikrofon weiter auf
            let _ = dictate::dictate_cancel(w.state());
            tester::reloaded(w.app_handle());
        })
        .setup(|app| { glass::apply(app); browsectl::start_bridge(app.handle().clone()); Ok(()) })
        .invoke_handler(tauri::generate_handler![
            lang::set_lang,
            board::board_read,
            board::board_write,
            board::board_remove,
            board::board_remote,
            board::board_publish,
            files::set_root,
            pick::pick_paths,
            pick::pick_save,
            pdf::pdf_save,
            dictate::dictate_status,
            dictate::dictate_download,
            dictate::dictate_start,
            dictate::dictate_stop,
            dictate::dictate_phone,
            dictate::dictate_cancel,
            obsidian::obsidian_vaults,
            obsidian::obsidian_links,
            obsidian::obsidian_link,
            files::close_root,
            files::list_dir,
            files::read_file,
            files::write_file,
            files::create_dir,
            files::append_line,
            copies::copy_prepare,
            copies::copy_changes,
            copies::copy_diff,
            copies::copy_clues,
            copies::copy_check,
            copies::project_changes,
            copies::project_clues,
            copies::copy_take,
            copies::copy_taken,
            copies::copy_undo,
            copies::copy_discard,
            copies::copy_catch_up,
            copies::copy_release,
            preview::preview_start,
            preview::preview_stop,
            preview::preview_status,
            tester::test_start,
            tester::test_stop,
            tester::test_status,
            tester::test_show,
            tester::test_shot,
            tester::test_shot_for_agent,
            chats::chats_list,
            chats::chats_read,
            chats::chats_save,
            chats::chats_delete,
            llm::llm_request,
            llm::run_command,
            llm::search_files,
            browsectl::browser_agent,
            keys::team_secret_get,
            keys::team_secret_save,
            keys::team_secret_delete,
            browsectl::browser_pause,
            browsectl::browser_paused,
            wiki::wiki_root,
            wiki::wiki_tree,
            wiki::wiki_read,
            wiki::wiki_write,
            wiki::wiki_mkdir,
            wiki::wiki_move,
            wiki::wiki_trash,
            wiki::wiki_attach,
            wiki::wiki_attach_path,
            wiki::wiki_asset,
            wiki::wiki_search,
            routine::browser_record_start,
            routine::browser_record_stop,
            routine::routines_list,
            routine::routines_save,
            routine::browser_routine_run,
            routine::browser_routine_stop,
            git::git_status,
            git::git_init,
            git::git_diff,
            git::git_diff_summary,
            git::git_show_head,
            git::git_branches,
            git::git_switch,
            git::git_commit,
            git::git_push,
            github::gh_login_start,
            github::gh_login_wait,
            github::gh_login_cancel,
            manage::pkg_outdated,
            github::gh_user,
            github::gh_logout,
            github::gh_repos,
            github::gh_clone,
            github::gh_create_pr,
            github::gh_pulls,
            github::gh_pr_diff,
            github::gh_pr_comment,
            github::gh_pr,
            github::gh_pr_merge,
            github::gh_checks,
            github::gh_check_log,
            github::gh_issues,
            files::attach_file,
            files::phone_photo,
            drafts::create_draft,
            drafts::is_draft,
            drafts::save_project_as,
            reader::web_read,
            browser::browser_open,
            browser::browser_go,
            browser::browser_is_open,
            agents::agent_status,
            ai::ai_suggest,
            ai::ai_route,
            ai::claude_limits,
            keys::key_present,
            keys::key_save,
            keys::key_delete,
            keys::key_test,
            claude::chat_start,
            claude::chat_send,
            claude::chat_respond,
            claude::chat_stop,
            codex::codex_start,
            codex::codex_send,
            codex::codex_respond, codex::codex_info, codex::codex_limits, codex::codex_stop,
            handover::computer_name, handover::handover_points, handover::handover_pack, handover::handover_piece, handover::handover_find, handover::handover_put, handover::handover_unpack, handover::handover_drop,
            acp::acp_start, acp::acp_send, acp::acp_respond, acp::acp_stop,
            skills::claude_skills,
            skills::install_claude_skill,
            wissen_tools::wissen_tool,
            mcp::mcp_list,
            mcp::mcp_save,
            telegram::tg_set_token,
            telegram::tg_status,
            telegram::tg_pair_start,
            telegram::tg_send,
            telegram::tg_queue,
            telegram::tg_withdraw,
            telegram::tg_ready,
            phone::phone_busy,
            phone::phone_shot,
            push::push_send,
            telegram::tg_answer,
            telegram::tg_clear,
            telegram::tg_resume,
            discord::dc_set_token,
            discord::dc_status,
            discord::dc_pair_start,
            discord::dc_send,
            discord::dc_answer,
            discord::dc_clear,
            discord::dc_resume,
            slack::sl_set_tokens,
            slack::sl_status,
            slack::sl_pair_start,
            slack::sl_send,
            slack::sl_answer,
            slack::sl_clear,
            slack::sl_resume,
            slack::sl_manifest,
            power::awake_set,
            power::battery_status,
            net::net_online,
            net::wifi_saved,
            net::net_watch_set,
            net::hotspot_bluetooth,
            glass::glass_mode,
            oauth::open_link,
            workspace::ws_connect,
            workspace::ws_status,
            workspace::ws_disconnect,
            workspace::self_exe,
            calendar::calendar_set,
            calendar::calendar_status,
            calendar::calendar_clear,
            calendar::calendar_fetch,
            oauth::mcp_oauth_connect,
            oauth::mcp_oauth_status,
            oauth::mcp_oauth_disconnect,
            term::term_start,
            term::term_write,
            term::term_resize,
            term::term_stop,
        ])
        .build(tauri::generate_context!())
        .expect("Lenzo Desktop konnte nicht starten")
        // Beim Beenden: die Energieeinstellung zurückstellen (Sleepless) und die App aus «Ausprobieren» stoppen
        .run(|app, event| match event {
            tauri::RunEvent::Exit => { let _ = power::restore(app); if let Some(w) = tauri::Manager::try_state::<net::Watch>(app) { net::release(&w); } tester::stop_all(app); preview::stop_all(app); }
            // Ein offenes Browserfenster hielte Lenzo sonst unsichtbar am Leben, samt der App aus «Ausprobieren»
            tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } if label == "main" => app.exit(0),
            _ => {}
        });
}
