// "Ezer updated" notifications: one short note per version. When a new version goes live, every member's bell
// gets it, and devices that chose "Ezer updates" get a push (once). Versions without a note send nothing.
module.exports = {
  "6.15.0": { title: "Ezer has new features ✨", body: "🎙 Lessons: record a lesson and get notes and flashcards. 🔔 Notifications on your devices. 💻 A Windows app. 🧭 A smarter Tab Guide.", url: "/?tab=lessons" },
  "6.19.0": { title: "✨ New in Ezer: Spaces, Snaps, Lessons and more", body: "✦ Spaces: talk to Sam together with friends. 📸 Snaps that disappear after one look. 🎙 Lessons: record a lesson, get notes and flashcards. 🔔 Notifications on your phone. 💻 Ezer for Windows. 🎮 Sam in Discord.", url: "/?tab=messages" }
};
