import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Sun, CalendarDays, Calendar, ListChecks, Repeat, Sunrise, Pill, MoonStar, GraduationCap, ClipboardList, Briefcase,
  Dumbbell, HeartPulse, Salad, Sparkles, Flower2, Target, Image, BookOpen, StickyNote, Wallet, PiggyBank, FolderKanban, Store,
  Clapperboard, Plane, MapPin, Users, Heart, Library, Gift, Camera, Bot, Settings, BarChart3,
} from "lucide-react";

export type FieldType = "text" | "textarea" | "date" | "time" | "number" | "money" | "select" | "url" | "rating" | "image" | "days" | "checkbox" | "tags";
export interface Field {
  key: string; label: string; type: FieldType; options?: { value: string; label: string }[]; placeholder?: string;
  /** render a progress bar of this numeric field against another numeric field */
  progressOf?: string; countdown?: boolean; hideInCard?: boolean; default?: unknown; step?: number;
}
export type Mode = "checklist" | "daily" | "cards" | "kanban" | "list";
export interface CollectionDef {
  id: string; label: string; item: string; mode: Mode; fields: Field[];
  /** sub-checklist items stored with parent_id */
  children?: { collection: string; label: string; fields?: Field[] };
  groupBy?: string; titleLabel?: string; titlePlaceholder?: string; emptyHint?: string;
  /** starter items the user can add with one click (never auto-inserted) */
  presets?: { title: string; data?: Record<string, unknown> }[];
  sortBy?: string;
  /** A shared view: shows (and adds to) items of another collection that match `data`, so one item lives in both places. */
  source?: { collection: string; data: Record<string, unknown> };
}
export interface ModuleDef { id: string; label: string; icon: LucideIcon; group: string; tagline: string; collections?: CollectionDef[] }

const opt = (...xs: string[]) => xs.map((x) => ({ value: x.toLowerCase().replace(/[^a-z0-9]+/g, "_"), label: x }));
const notes: Field = { key: "notes", label: "Notes", type: "textarea", hideInCard: true };
const date = (label = "Date", key = "date", countdown = false): Field => ({ key, label, type: "date", countdown });
const time: Field = { key: "time", label: "Time", type: "time" };
const reminder: Field = { key: "reminder", label: "Reminder time", type: "time", hideInCard: true };
const days: Field = { key: "days", label: "Days", type: "days", hideInCard: true };
const priority: Field = { key: "priority", label: "Priority", type: "select", options: opt("High", "Medium", "Low") };
const WISH_FIELDS: Field[] = [{ key: "category", label: "Category", type: "select", options: opt("Fashion", "Beauty", "Tech", "Home", "Experience", "Books") }, { key: "price", label: "Price", type: "money" }, priority, { key: "link", label: "Link", type: "url" }, { key: "image", label: "Photo", type: "image" }];
const cost = (label = "Budget"): Field => ({ key: "budget", label, type: "money" });

export const SLOT_OPTIONS = opt("Morning", "Midday", "Evening", "Night");

export const MODULES: ModuleDef[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Plan", tagline: "Your life, at a glance" },
  { id: "day", label: "My Day", icon: Sun, group: "Plan", tagline: "Hour by hour, one thing at a time" },
  { id: "week", label: "My Week", icon: CalendarDays, group: "Plan", tagline: "Drag an event to move it" },
  { id: "calendar", label: "Calendar", icon: Calendar, group: "Plan", tagline: "Your month, your deadlines" },
  { id: "tasks", label: "Tasks", icon: ListChecks, group: "Plan", tagline: "Everything you need to get done" },
  { id: "habits", label: "Habits", icon: Repeat, group: "Rituals", tagline: "Small things, every day" },
  { id: "routines", label: "Routines", icon: Sunrise, group: "Rituals", tagline: "Morning & evening rituals" },
  { id: "supplements", label: "Supplements", icon: Pill, group: "Rituals", tagline: "Taken / not taken — your own list" },
  { id: "prayers", label: "Prayers", icon: MoonStar, group: "Rituals", tagline: "Five daily prayers" },
  { id: "studies", label: "Studies", icon: GraduationCap, group: "Grow", tagline: "Subjects, chapters, revisions" },
  {
    id: "exams", label: "Exams", icon: ClipboardList, group: "Grow", tagline: "Countdowns, revisions & grades",
    collections: [
      { id: "exams", label: "Exams", item: "exam", mode: "cards", sortBy: "date", fields: [date("Exam date", "date", true), time, { key: "room", label: "Room / place", type: "text" }, { key: "coefficient", label: "Coefficient", type: "number" }, { key: "grade", label: "Grade", type: "number", step: 0.25 }, { key: "outOf", label: "Out of", type: "number", default: 20 }, notes],
        children: { collection: "exam_topics", label: "Revision checklist" }, emptyHint: "Add an exam to start your countdown." },
      { id: "assignments", label: "Assignments", item: "assignment", mode: "checklist", sortBy: "due", fields: [date("Due", "due", true), { key: "subject", label: "Subject", type: "text" }, priority, { key: "grade", label: "Grade", type: "number" }, notes] },
      { id: "grades", label: "Grades", item: "grade", mode: "list", fields: [{ key: "subject", label: "Subject", type: "text" }, { key: "grade", label: "Grade", type: "number", step: 0.25 }, { key: "outOf", label: "Out of", type: "number", default: 20 }, { key: "coefficient", label: "Coefficient", type: "number", default: 1 }, date()] },
    ],
  },
  {
    id: "career", label: "Career", icon: Briefcase, group: "Grow", tagline: "Build the career you want",
    collections: [
      { id: "applications", label: "Applications", item: "application", mode: "kanban", groupBy: "status", titleLabel: "Company / role",
        fields: [{ key: "status", label: "Status", type: "select", options: opt("Wishlist", "Applied", "Interview", "Offer", "Rejected"), default: "wishlist" }, { key: "type", label: "Type", type: "select", options: opt("Internship", "Job", "Freelance") }, date("Applied on"), { key: "link", label: "Link", type: "url" }, notes],
        children: { collection: "application_steps", label: "Interview prep" } },
      { id: "career_goals", label: "Objectives", item: "objective", mode: "checklist", fields: [date("Target date", "due", true), notes], children: { collection: "career_steps", label: "Steps" } },
      { id: "skills", label: "Skills", item: "skill", mode: "cards", fields: [{ key: "level", label: "Level (0–10)", type: "number", progressOf: "target" }, { key: "target", label: "Target level", type: "number", default: 10 }, { key: "category", label: "Category", type: "text" }, notes], children: { collection: "skill_resources", label: "Learning roadmap" } },
      { id: "certificates", label: "Certificates", item: "certificate", mode: "list", fields: [{ key: "issuer", label: "Issuer", type: "text" }, date("Obtained"), { key: "link", label: "Link", type: "url" }] },
      { id: "cv", label: "CV & docs", item: "document", mode: "list", titleLabel: "Document", fields: [{ key: "link", label: "Link", type: "url" }, { key: "version", label: "Version", type: "text" }, date("Updated"), notes] },
    ],
  },
  { id: "fitness", label: "Fitness", icon: Dumbbell, group: "Body", tagline: "Move, lift, progress" },
  { id: "health", label: "Health", icon: HeartPulse, group: "Body", tagline: "Water, sleep & wellbeing" },
  {
    id: "nutrition", label: "Nutrition", icon: Salad, group: "Body", tagline: "Meal plan & food diary",
    collections: [
      { id: "meals", label: "Food diary", item: "meal", mode: "checklist", groupBy: "meal", sortBy: "date", titleLabel: "What did you eat?",
        fields: [date(), { key: "meal", label: "Meal", type: "select", options: opt("Breakfast", "Lunch", "Snack", "Dinner") }, { key: "calories", label: "Calories (kcal)", type: "number" }, { key: "protein", label: "Protein (g)", type: "number" }, notes] },
      { id: "meal_plan", label: "Meal planner", item: "planned meal", mode: "checklist", groupBy: "weekday", fields: [{ key: "weekday", label: "Day", type: "select", options: opt("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday") }, { key: "meal", label: "Meal", type: "select", options: opt("Breakfast", "Lunch", "Snack", "Dinner") }, notes], children: { collection: "meal_ingredients", label: "Groceries" } },
      { id: "recipes", label: "Recipes", item: "recipe", mode: "cards", fields: [{ key: "time", label: "Prep time (min)", type: "number" }, { key: "link", label: "Link", type: "url" }, { key: "image", label: "Photo", type: "image" }, notes], children: { collection: "recipe_ingredients", label: "Ingredients" } },
    ],
  },
  {
    id: "beauty", label: "Beauty", icon: Sparkles, group: "Body", tagline: "Skincare & haircare rituals",
    collections: [
      { id: "skincare", label: "Skincare routine", item: "step", mode: "daily", groupBy: "slot", titleLabel: "Step",
        fields: [{ key: "slot", label: "When", type: "select", options: opt("Morning", "Evening"), default: "morning" }, { key: "product", label: "Product", type: "text" }, days, reminder],
        presets: [{ title: "Cleanser", data: { slot: "morning" } }, { title: "Vitamin C serum", data: { slot: "morning" } }, { title: "Moisturiser", data: { slot: "morning" } }, { title: "Sunscreen", data: { slot: "morning" } }, { title: "Double cleanse", data: { slot: "evening" } }, { title: "Treatment / serum", data: { slot: "evening" } }, { title: "Night cream", data: { slot: "evening" } }] },
      { id: "haircare", label: "Haircare", item: "hair step", mode: "daily", groupBy: "kind", titleLabel: "Step",
        fields: [{ key: "kind", label: "Type", type: "select", options: opt("Wash day", "Mask", "Treatment", "Oiling", "Styling"), default: "wash_day" }, { key: "product", label: "Product", type: "text" }, days, reminder],
        presets: [{ title: "Wash & condition", data: { kind: "wash_day", days: [1, 4] } }, { title: "Hair mask", data: { kind: "mask", days: [0] } }, { title: "Scalp oiling", data: { kind: "oiling", days: [3, 6] } }] },
      { id: "beauty_products", label: "Products library", item: "product", mode: "cards", groupBy: "category",
        fields: [{ key: "brand", label: "Brand", type: "text" }, { key: "category", label: "Category", type: "select", options: opt("Skincare", "Haircare", "Makeup", "Body", "Fragrance") }, { key: "opened", label: "Opened on", type: "date" }, { key: "rating", label: "Rating", type: "rating" }, { key: "price", label: "Price", type: "money" }, { key: "image", label: "Photo", type: "image" }, notes] },
      { id: "hair_log", label: "Hair progress", item: "entry", mode: "list", sortBy: "date", titleLabel: "What changed?", fields: [date(), { key: "length", label: "Length (cm)", type: "number" }, { key: "image", label: "Photo", type: "image" }, notes] },
    ],
  },
  {
    id: "selfcare", label: "Self-Care", icon: Flower2, group: "Body", tagline: "You deserve this",
    collections: [
      { id: "selfcare_appointments", label: "Appointments", item: "appointment", mode: "checklist", sortBy: "date", fields: [date("Date", "date", true), time, { key: "place", label: "Place", type: "text" }, { key: "price", label: "Price", type: "money" }, notes] },
      { id: "maintenance", label: "Personal maintenance", item: "task", mode: "checklist", fields: [{ key: "every", label: "Every (days)", type: "number" }, date("Last done", "last"), notes],
        presets: [{ title: "Nails", data: { every: 14 } }, { title: "Haircut", data: { every: 60 } }, { title: "Eyebrows", data: { every: 21 } }, { title: "Change pillowcase", data: { every: 7 } }] },
      { id: "selfcare_challenges", label: "Challenges", item: "challenge", mode: "cards", fields: [date("Start", "start"), { key: "length", label: "Length (days)", type: "number", default: 30 }, notes], children: { collection: "challenge_days", label: "Check-ins" } },
      { id: "beauty_wishlist", label: "Beauty wishlist", item: "wish", mode: "cards", source: { collection: "wishlist", data: { category: "beauty" } }, fields: WISH_FIELDS },
    ],
  },
  { id: "goals", label: "Goals", icon: Target, group: "Dream", tagline: "Steps, not resolutions" },
  { id: "vision", label: "Vision Board", icon: Image, group: "Dream", tagline: "What I'm creating this year" },
  { id: "journal", label: "Journal", icon: BookOpen, group: "Dream", tagline: "One page a day" },
  {
    id: "notes", label: "Notes", icon: StickyNote, group: "Dream", tagline: "Quick thoughts, organised",
    collections: [
      { id: "notes", label: "Notes", item: "note", mode: "cards", groupBy: "folder", titleLabel: "Title",
        fields: [{ key: "folder", label: "Folder", type: "text", placeholder: "Ideas, Shopping, Uni…" }, { key: "important", label: "Important", type: "checkbox" }, { key: "tags", label: "Tags", type: "tags" }, { key: "body", label: "Note", type: "textarea" }] },
    ],
  },
  { id: "finance", label: "Finance", icon: Wallet, group: "Money", tagline: "Budget, income & spending" },
  { id: "savings", label: "Savings", icon: PiggyBank, group: "Money", tagline: "Save for what matters" },
  { id: "projects", label: "Projects", icon: FolderKanban, group: "Create", tagline: "Kanban for everything you build" },
  {
    id: "business", label: "Business", icon: Store, group: "Create", tagline: "Ideas, goals and growth",
    collections: [
      { id: "business_ideas", label: "Ideas", item: "idea", mode: "kanban", groupBy: "stage", fields: [{ key: "stage", label: "Stage", type: "select", options: opt("Idea", "Validating", "Building", "Launched", "Parked"), default: "idea" }, { key: "rating", label: "Excitement", type: "rating" }, notes], children: { collection: "idea_steps", label: "Next steps" } },
      { id: "business_goals", label: "Business goals", item: "goal", mode: "cards", fields: [{ key: "current", label: "Current", type: "number", progressOf: "target" }, { key: "target", label: "Target", type: "number" }, { key: "unit", label: "Unit", type: "text", placeholder: "€, clients, followers…" }, date("Deadline", "deadline", true), notes] },
      { id: "work_tasks", label: "Work tasks", item: "task", mode: "checklist", sortBy: "due", fields: [date("Due", "due"), priority, notes] },
      { id: "marketing", label: "Marketing", item: "activity", mode: "kanban", groupBy: "status", fields: [{ key: "status", label: "Status", type: "select", options: opt("Planned", "Running", "Done"), default: "planned" }, { key: "channel", label: "Channel", type: "text" }, cost("Budget"), date("Start", "start"), { key: "result", label: "Result", type: "text" }] },
      { id: "social_stats", label: "Analytics log", item: "snapshot", mode: "list", sortBy: "date", titleLabel: "Account", fields: [date(), { key: "followers", label: "Followers", type: "number" }, { key: "reach", label: "Reach", type: "number" }, { key: "engagement", label: "Engagement %", type: "number", step: 0.1 }, notes] },
    ],
  },
  {
    id: "content", label: "Content Planner", icon: Clapperboard, group: "Create", tagline: "Plan, film, post",
    collections: [
      { id: "content", label: "Pipeline", item: "post", mode: "kanban", groupBy: "status", titleLabel: "Post idea",
        fields: [{ key: "status", label: "Status", type: "select", options: opt("Idea", "Scripted", "Filmed", "Edited", "Scheduled", "Posted"), default: "idea" }, { key: "platform", label: "Platform", type: "select", options: opt("Instagram", "TikTok", "YouTube", "LinkedIn", "Pinterest", "Blog") }, { key: "format", label: "Format", type: "select", options: opt("Reel", "Carousel", "Story", "Post", "Video", "Live") }, date("Publish date", "date"), time, { key: "image", label: "Cover", type: "image" }, { key: "caption", label: "Caption / script", type: "textarea" }],
        children: { collection: "content_steps", label: "Checklist" } },
    ],
  },
  {
    id: "travel", label: "Travel", icon: Plane, group: "Life", tagline: "Where to next?",
    collections: [
      { id: "trips", label: "Trips", item: "trip", mode: "cards", sortBy: "start", titleLabel: "Destination",
        fields: [date("From", "start", true), date("To", "end"), { key: "stay", label: "Accommodation", type: "text" }, { key: "transport", label: "Transport", type: "text" }, cost(), { key: "spent", label: "Spent so far", type: "money" }, { key: "image", label: "Photo", type: "image" }, notes],
        children: { collection: "trip_items", label: "Packing & itinerary" } },
      { id: "destinations", label: "Dream destinations", item: "destination", mode: "checklist", fields: [{ key: "country", label: "Country", type: "text" }, { key: "season", label: "Best season", type: "text" }, { key: "image", label: "Photo", type: "image" }] },
    ],
  },
  {
    id: "outings", label: "Outings", icon: MapPin, group: "Life", tagline: "Plans, people & places",
    collections: [
      { id: "outings", label: "Outings", item: "outing", mode: "cards", sortBy: "date",
        fields: [date("Date", "date", true), time, { key: "place", label: "Place", type: "text" }, { key: "people", label: "People joining", type: "tags" }, cost(), { key: "outfit", label: "Outfit", type: "text" }, { key: "image", label: "Photo", type: "image" }, notes],
        children: { collection: "outing_prep", label: "Preparation checklist" } },
      { id: "places", label: "Places to try", item: "place", mode: "checklist", groupBy: "type", fields: [{ key: "type", label: "Type", type: "select", options: opt("Café", "Restaurant", "Activity", "Shop", "Nature") }, { key: "city", label: "City", type: "text" }, { key: "rating", label: "Rating", type: "rating" }, { key: "link", label: "Link", type: "url" }] },
    ],
  },
  {
    id: "social", label: "Social Life", icon: Users, group: "Life", tagline: "Events & important dates",
    collections: [
      { id: "social_events", label: "Events", item: "event", mode: "checklist", sortBy: "date", fields: [date("Date", "date", true), time, { key: "place", label: "Place", type: "text" }, { key: "people", label: "With", type: "tags" }, notes] },
      { id: "important_dates", label: "Important dates", item: "date", mode: "list", sortBy: "date", fields: [date("Date", "date", true), { key: "yearly", label: "Every year", type: "checkbox", default: true }, notes] },
    ],
  },
  {
    id: "people", label: "People I Love", icon: Heart, group: "Life", tagline: "Birthdays, gifts & memories",
    collections: [
      { id: "people", label: "People", item: "person", mode: "cards", groupBy: "relation", titleLabel: "Name",
        fields: [{ key: "relation", label: "Relation", type: "select", options: opt("Family", "Friend", "Partner", "Colleague") }, { key: "birthday", label: "Birthday", type: "date" }, { key: "phone", label: "Phone", type: "text" }, { key: "likes", label: "Loves", type: "tags" }, { key: "image", label: "Photo", type: "image" }, notes],
        children: { collection: "gift_ideas", label: "Gift ideas" } },
    ],
  },
  { id: "books", label: "Books", icon: Library, group: "Life", tagline: "Read more, remember more" },
  {
    id: "wishlist", label: "Wishlist", icon: Gift, group: "Life", tagline: "Things I'd love",
    collections: [
      { id: "wishlist", label: "Wishlist", item: "wish", mode: "cards", groupBy: "category",
        fields: WISH_FIELDS },
    ],
  },
  {
    id: "memories", label: "Memories", icon: Camera, group: "Life", tagline: "Moments worth keeping",
    collections: [
      { id: "memories", label: "Memories", item: "memory", mode: "cards", sortBy: "date", fields: [date(), { key: "image", label: "Photo", type: "image" }, { key: "people", label: "With", type: "tags" }, { key: "place", label: "Place", type: "text" }, { key: "story", label: "Story", type: "textarea" }] },
    ],
  },
  { id: "assistant", label: "AI Assistant", icon: Bot, group: "System", tagline: "Plan smarter with AI" },
  { id: "analytics", label: "Analytics", icon: BarChart3, group: "System", tagline: "Your progress in numbers" },
  { id: "settings", label: "Settings", icon: Settings, group: "System", tagline: "Make it yours" },
];
export const moduleById = (id: string) => MODULES.find((m) => m.id === id);
export const GROUPS = ["Plan", "Rituals", "Grow", "Body", "Dream", "Money", "Create", "Life", "System"];
