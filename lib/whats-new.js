// "Ezer updated" notifications: one short note per version. When a new version goes live, every member's bell
// gets it, and devices that chose "Ezer updates" get a push (once). Versions without a note send nothing.
module.exports = {
  "6.15.0": { title: "Ezer has new features ✨", body: "🎙 Lessons: record a lesson and get notes and flashcards. 🔔 Notifications on your devices. 💻 A Windows app. 🧭 A smarter Tab Guide.", url: "/?tab=lessons" },
  "6.18.0": { title: "✨ New in Ezer: Lessons, Snaps and more", body: "🎙 Record a lesson and Sam makes your notes and flashcards. 📸 Snaps that disappear after one look. 🖼️ Group pictures. 🔔 Notifications on your phone. 💻 Ezer for Windows. 🎮 Sam in Discord.", url: "/?tab=lessons" }
};
