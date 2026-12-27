// The Settings page is drawn from this list. Defaults and validation live in src/settings.js.
export const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const categories = ['Video', 'Audio', 'Images', 'Documents', 'Archives', 'Programs', 'Other'];

const speedPresets = [[0, 'Unlimited'], [1024, '1 MB/s'], [5120, '5 MB/s'], [10240, '10 MB/s']];

export const groups = [
  {
    id: 'general',
    label: 'General',
    fields: [
      { key: 'appearance', type: 'select', label: 'Appearance', options: [['system', 'Same as system'], ['light', 'Light'], ['dark', 'Dark']] },
      { key: 'download_path', type: 'folder', label: 'Download folder', help: 'Used for torrents and direct downloads.' },
      { key: 'seed_after_done', type: 'toggle', label: 'Keep seeding finished torrents', help: 'When off, finished torrents are paused.' },
      { key: 'resume_on_startup', type: 'toggle', label: 'Continue downloads at startup', help: 'Direct downloads only. When off, they wait paused.' },
      { key: 'clipboard_monitor', type: 'toggle', label: 'Watch the clipboard for links', help: 'Offers links you copy in other apps. Nothing starts until you confirm.' }
    ]
  },
  {
    id: 'downloads',
    label: 'Downloads',
    note: 'These settings are for direct downloads, not torrents.',
    fields: [
      { key: 'max_concurrent', type: 'number', label: 'Downloads at once', min: 1, max: 10 },
      { key: 'connections_per_file', type: 'number', label: 'Connections per file', min: 1, max: 64, help: 'More can be faster when a server limits each connection. HeapSeed uses one when the server does not allow more.' },
      { key: 'duplicate_policy', type: 'select', label: 'When a link is already in the list', options: [['ask', 'Ask me'], ['rename', 'Download a copy'], ['replace', 'Replace it']] },
      { key: 'auto_categorize', type: 'toggle', label: 'Sort files into folders by type' },
      { key: 'category_dirs', type: 'categories', label: 'Folders', when: 'auto_categorize' }
    ]
  },
  {
    id: 'bandwidth',
    label: 'Bandwidth',
    note: 'Torrents and direct downloads have separate limits. 0 means unlimited.',
    fields: [
      { key: 'http_limit_kb', type: 'number', label: 'Direct download limit', unit: 'KB/s', presets: speedPresets },
      { key: 'down_limit_kb', type: 'number', label: 'Torrent download limit', unit: 'KB/s', presets: speedPresets },
      { key: 'up_limit_kb', type: 'number', label: 'Torrent upload limit while downloading', unit: 'KB/s' },
      { key: 'seed_up_limit_kb', type: 'number', label: 'Torrent upload limit while only seeding', unit: 'KB/s' }
    ]
  },
  {
    id: 'schedule',
    label: 'Schedule',
    note: 'These settings are for direct downloads, not torrents.',
    fields: [
      { key: 'schedule_enabled', type: 'toggle', label: 'Only download at certain times', help: 'Downloads stop when the time is over and continue the next time.' },
      { key: 'schedule_start', type: 'time', label: 'From', when: 'schedule_enabled' },
      { key: 'schedule_stop', type: 'time', label: 'Until', when: 'schedule_enabled' },
      { key: 'schedule_days', type: 'days', label: 'Days', help: 'Choose none for every day.', when: 'schedule_enabled' },
      { key: 'night_limit_kb', type: 'number', label: 'Night speed limit', unit: 'KB/s', help: 'Replaces the direct download limit during these hours. 0 turns it off.' },
      { key: 'night_start', type: 'time', label: 'Night starts', when: 'night_limit_kb' },
      { key: 'night_end', type: 'time', label: 'Night ends', when: 'night_limit_kb' }
    ]
  },
  {
    id: 'network',
    label: 'Network',
    note: 'These settings are for direct downloads. Torrents and search do not use the proxy, so it does not hide them.',
    fields: [
      { key: 'proxy_url', type: 'text', label: 'Proxy', placeholder: 'socks5://127.0.0.1:1080', help: 'Leave empty to use the system settings. Proxies that need a password are not supported.' },
      { key: 'max_retries', type: 'number', label: 'Retries after an error', max: 50 },
      { key: 'retry_delay_s', type: 'number', label: 'Wait before the first retry', unit: 'seconds', min: 1, max: 600, help: 'Doubles after each failed try.' },
      { key: 'block_private_urls', type: 'toggle', label: 'Block links to your local network', help: 'Stops links from reaching your router or other devices. Turn off to download from a home server.' }
    ]
  },
  {
    id: 'notifications',
    label: 'Notifications',
    fields: [
      { key: 'on_torrent_done', type: 'select', label: 'When a torrent finishes', options: [['nothing', 'Do nothing'], ['mag_sound', 'Play sound'], ['mag_notification', 'Notification with app sound'], ['system_notification', 'Notification with system sound'], ['silent_notification', 'Silent notification']] },
      { key: 'notify_download_done', type: 'toggle', label: 'Notify when a direct download finishes' },
      { key: 'notify_download_failed', type: 'toggle', label: 'Notify when a direct download fails' }
    ]
  },
  {
    id: 'system',
    label: 'System',
    fields: [
      { key: 'close_to_tray', type: 'toggle', label: 'Keep running in the tray when closed', help: 'Transfers continue until you quit from the tray icon.' },
      { key: 'launch_at_login', type: 'toggle', label: 'Start when I sign in', needs: 'canLaunchAtLogin' },
      { type: 'action', action: 'handler', label: 'Default torrent app', button: 'Make default', needs: 'canSetDefault' },
      { key: 'auto_update', type: 'toggle', label: 'Check for updates at startup' },
      { type: 'action', action: 'updates', label: 'Updates', button: 'Check now' },
      { type: 'version', label: 'Version' }
    ]
  }
];
