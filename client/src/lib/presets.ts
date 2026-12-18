import type { NewItem } from "./store";
/** Optional starter content — only ever added when the user clicks a button. */
export const PRESET_ROUTINE: NewItem[] = [
  ["Wake up", "morning", "07:00"], ["Make bed", "morning"], ["Drink a glass of water", "morning"], ["Skincare", "morning"], ["Get ready", "morning"], ["Plan my day", "morning"],
  ["Evening supplements", "evening"], ["Skincare", "evening"], ["Haircare", "evening"], ["Journal", "evening"], ["Prepare tomorrow", "evening"], ["Phone down, sleep prep", "evening", "22:30"],
].map(([title, slot, reminder], i) => ({ collection: "routine", title: title!, data: { slot, ...(reminder ? { reminder } : {}) }, position: i }));

export const HABIT_LIBRARY: { title: string; category: string; type?: "build" | "quit"; icon?: string }[] = [
  { title: "Move for 30 minutes", category: "sport", icon: "🏃‍♀️" }, { title: "Read before bed", category: "self", icon: "📖" }, { title: "Drink 2L of water", category: "health", icon: "💧" },
  { title: "Phone down by 10", category: "self", icon: "📵" }, { title: "Plan tomorrow", category: "work", icon: "🗓️" }, { title: "10 min stretching", category: "sport", icon: "🧘‍♀️" },
  { title: "8,000 steps", category: "sport", icon: "👟" }, { title: "Protein with every meal", category: "health", icon: "🥚" }, { title: "Journal 5 min", category: "self", icon: "✍️" },
  { title: "Learn a language 15 min", category: "study", icon: "🗣️" }, { title: "Quran / spiritual reading", category: "self", icon: "📿" }, { title: "In bed by 11", category: "health", icon: "🌙" },
  { title: "No sugar", category: "health", type: "quit", icon: "🍬" }, { title: "No scrolling at night", category: "self", type: "quit", icon: "📱" }, { title: "No smoking", category: "health", type: "quit", icon: "🚭" },
];
