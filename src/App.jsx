  import PulsePage from "./PulsePage";
  import StudentAssistant from "./StudentAssistant";
  import { useEffect, useMemo, useState } from "react";
  import {
    LayoutDashboard,
    CheckSquare,
    ShieldCheck,
    CalendarDays,
    Target,
    BarChart3,
    Settings,
    Search,
    Plus,
    ChevronLeft,
    ChevronRight,
    Check,
    Clock3,
    Play,
    Pause,
    Square,
    Flame,
    Leaf,
    Menu,
    X,
    ArrowUpRight,
    CircleCheck,
    Sun,
    Trash2,
    LogOut,
    TrendingUp,
    ListTodo,
    CalendarCheck,
    Sparkles,
  GraduationCap,
   Newspaper,
      //Sparkles,
    Layers,
  // Circle,
  Bell,
    Circle,
  } from "lucide-react";

  import "./App.css";
  import Auth from "./Auth";
  import { getNextScheduledTask } from "./utils/nextTask";
  import { playReminderTone, unlockReminderAudio } from "./utils/reminderSound";

  const API = (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api").replace(/\/+$/, "");

  const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My Tasks", icon: CheckSquare },
  { label: "Daily Routine", icon: Target },
  { label: "Calendar", icon: CalendarDays },
  { label: "Analytics", icon: BarChart3 },
  { label: "Smart Time Coach", icon: Sparkles },
  { label: "Student Assistant", icon: GraduationCap },
  { label: "Dayflow Pulse", icon: Newspaper },
];

  function formatDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }

  function formatReadableDate(date) {
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }

  function formatShortDate(dateString) {
    if (!dateString) return "No date";

    const date = new Date(`${dateString}T00:00:00`);

    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  }

  function formatTimerDuration(totalSeconds) {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds || 0));

    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const seconds = safeSeconds % 60;

    return [hours, minutes, seconds]
      .map((value) => String(value).padStart(2, "0"))
      .join(":");
  }

  function getInitials(name = "") {
    return name
      .trim()
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  }



  function App() {
    // BROWSER PUSH NOTIFICATIONS
const [pushPermission, setPushPermission] = useState(
  "Notification" in window
    ? Notification.permission
    : "unsupported"
);

const [pushLoading, setPushLoading] = useState(false);
const [pushMessage, setPushMessage] = useState("");
    
    // AUTHENTICATION
    const [currentUser, setCurrentUser] = useState(null);
    const [authChecking, setAuthChecking] = useState(true);

    const defaultReminderSettings = {
      taskReminders: true,
      routineReminders: true,
      estimatedTimeAlerts: true,
      nextTaskAlerts: true,
      reminderSound: false,
      snoozeDuration: "10",
    };
    const [reminderSettings, setReminderSettings] = useState(() => {
      try {
        const saved = localStorage.getItem("dayflow_reminder_settings");
        return saved
          ? { ...defaultReminderSettings, ...JSON.parse(saved) }
          : defaultReminderSettings;
      } catch {
        return defaultReminderSettings;
      }
    });
    const [preferenceSyncMessage, setPreferenceSyncMessage] = useState("");

    // APPLICATION NAVIGATION
    const [activeNav, setActiveNav] = useState("Overview");
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [search, setSearch] = useState("");

    // TASKS
    const [tasks, setTasks] = useState([]);
    const [tasksLoading, setTasksLoading] = useState(true);
    const [taskError, setTaskError] = useState("");
    // SMART TIME COACH - TIMER
  const [timerActionLoading, setTimerActionLoading] = useState({});

    // SMART TIME COACH - AI SUGGESTIONS
    const [aiSuggestions, setAiSuggestions] = useState([]);
    const [aiLoading, setAiLoading] = useState(false);
    const [aiError, setAiError] = useState("");
    const [aiHasLoaded, setAiHasLoaded] = useState(false);
    const [aiSuggestionStatus, setAiSuggestionStatus] = useState({});

    const [taskFilter, setTaskFilter] = useState("All");
    const [priorityFilter, setPriorityFilter] = useState("All");
    const [categoryFilter, setCategoryFilter] = useState("All");
    const [sortBy, setSortBy] = useState("date");


// SMART TASK TIME REMINDERS
const [activeTimeReminder, setActiveTimeReminder] = useState(null);
const [remindedTaskIds, setRemindedTaskIds] = useState([]);
const [snoozedUntil, setSnoozedUntil] = useState({});
// DAILY ROUTINE REMINDERS
const [activeRoutineReminder, setActiveRoutineReminder] = useState(null);
const [routineRemindedKeys, setRoutineRemindedKeys] = useState([]);
const [routineSnoozedUntil, setRoutineSnoozedUntil] = useState({});

// Keep the timer clock updated while Dayflow is open


// Check whether any running task has reached its estimated duration

useEffect(() => {
  const checkReminders = () => {
    if (!reminderSettings.estimatedTimeAlerts) return;

    const now = Date.now();

    const eligibleTask = tasks.find((task) => {
      if (task.completed) return false;
      if (task.timerStatus !== "running") return false;
      if (!task.estimatedDuration) return false;
      if (remindedTaskIds.includes(task.id)) return false;
      if (!task.lastTimerStartedAt) return false;

      if (
        snoozedUntil[task.id] &&
        now < snoozedUntil[task.id]
      ) {
        return false;
      }

      const currentSessionSeconds = Math.max(
        0,
        Math.floor(
          (now - new Date(task.lastTimerStartedAt).getTime()) / 1000
        )
      );

      const totalSeconds =
        (task.totalTimeSpentSeconds || 0) + currentSessionSeconds;

      return totalSeconds >= task.estimatedDuration * 60;
    });

    if (eligibleTask) {
      setRemindedTaskIds((previous) => [
        ...previous,
        eligibleTask.id,
      ]);

      setActiveTimeReminder(eligibleTask);
    }
  };

  const interval = setInterval(checkReminders, 1000);

  checkReminders();

  return () => clearInterval(interval);
}, [tasks, remindedTaskIds, snoozedUntil, activeTimeReminder, reminderSettings.estimatedTimeAlerts]);

// ----------------------------------------
// DAILY ROUTINE REMINDER DETECTION
// ----------------------------------------




    // ROUTINES
    const [routines, setRoutines] = useState([]);
    const [routinesLoading, setRoutinesLoading] = useState(true);
    const [routineError, setRoutineError] = useState("");

    // DATE
    const [selectedDate, setSelectedDate] = useState(new Date());

    // MODALS
    const [showAddTask, setShowAddTask] = useState(false);
    const [showAddRoutine, setShowAddRoutine] = useState(false);

    const [newTask, setNewTask] = useState("");
    const [newTaskEstimatedDuration, setNewTaskEstimatedDuration] = useState("");
    const [newTaskDate, setNewTaskDate] = useState(formatDate(new Date()));
    const [newTaskPriority, setNewTaskPriority] = useState("Medium");

    const [newRoutine, setNewRoutine] = useState("");
    const [newRoutineTime, setNewRoutineTime] = useState("");

    const token = () => localStorage.getItem("dayflow_token");

    useEffect(() => {
      if (!currentUser) {
        setReminderSettings(defaultReminderSettings);
        localStorage.setItem(
          "dayflow_reminder_settings",
          JSON.stringify(defaultReminderSettings)
        );
        setPreferenceSyncMessage("");
        return;
      }

      let cancelled = false;
      const savedToken = token();

      async function loadNotificationPreferences() {
        if (!savedToken) return;

        try {
          const response = await fetch(
            `${API}/auth/notification-preferences`,
            { headers: { Authorization: `Bearer ${savedToken}` } }
          );
          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.message || "Unable to load notification preferences.");
          }

          if (cancelled) return;
          const preferences = {
            ...defaultReminderSettings,
            ...(data.notificationPreferences || {}),
          };
          setReminderSettings(preferences);
          localStorage.setItem(
            "dayflow_reminder_settings",
            JSON.stringify(preferences)
          );
          setPreferenceSyncMessage("");
        } catch (error) {
          if (!cancelled) {
            console.error("Notification preference sync:", error);
            setPreferenceSyncMessage(
              "Using saved device preferences; account sync is unavailable."
            );
          }
        }
      }

      loadNotificationPreferences();
      return () => {
        cancelled = true;
      };
    }, [currentUser?.id]);

    async function updateReminderSetting(key, value) {
      if (key === "reminderSound" && value) {
        const AudioContextClass =
          window.AudioContext || window.webkitAudioContext;
        unlockReminderAudio(AudioContextClass);
      }

      const updated = { ...reminderSettings, [key]: value };
      setReminderSettings(updated);
      localStorage.setItem(
        "dayflow_reminder_settings",
        JSON.stringify(updated)
      );

      const savedToken = token();
      if (!savedToken) return;

      try {
        const response = await fetch(
          `${API}/auth/notification-preferences`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${savedToken}`,
            },
            body: JSON.stringify({ [key]: value }),
          }
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to save notification preferences.");
        }

        const preferences = {
          ...defaultReminderSettings,
          ...(data.notificationPreferences || updated),
        };
        setReminderSettings(preferences);
        localStorage.setItem(
          "dayflow_reminder_settings",
          JSON.stringify(preferences)
        );
        setPreferenceSyncMessage("");
      } catch (error) {
        console.error("Notification preference save:", error);
        setPreferenceSyncMessage(
          "Saved on this device, but account sync failed. Changes may not follow you to other devices."
        );
      }
    }

    const selectedDateString = formatDate(selectedDate);
    const todayString = formatDate(new Date());

    useEffect(() => {
  if (activeRoutineReminder || activeTimeReminder) return;

  const checkRoutineReminders = () => {
    const now = new Date();

    const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")}`;

    const currentDate = formatDate(now);

    if (!reminderSettings.routineReminders) return;

    const dueRoutine = routines.find((routine) => {
      if (!routine.time) return false;

      if (routine.time !== currentTime) return false;

      const reminderKey = `${currentDate}-${routine.id}`;

      if (routineRemindedKeys.includes(reminderKey)) return false;

      if ((routine.completedDates || []).includes(currentDate)) {
        return false;
      }

      if (
        routineSnoozedUntil[reminderKey] &&
        Date.now() < routineSnoozedUntil[reminderKey]
      ) {
        return false;
      }

      return true;
    });

    if (dueRoutine) {
      const reminderKey = `${currentDate}-${dueRoutine.id}`;

      setRoutineRemindedKeys((previous) => [
        ...previous,
        reminderKey,
      ]);

      setActiveRoutineReminder({
        ...dueRoutine,
        reminderKey,
        reminderDate: currentDate,
      });
    }
  };

  const interval = setInterval(checkRoutineReminders, 1000);

  checkRoutineReminders();

  return () => clearInterval(interval);
}, [
  routines,
  routineRemindedKeys,
  routineSnoozedUntil,
  activeRoutineReminder,
  activeTimeReminder,
  reminderSettings.routineReminders,
]);

    // Play a short in-app tone when a task or routine reminder appears.
    useEffect(() => {
      if (
        !reminderSettings.reminderSound ||
        (!activeTimeReminder && !activeRoutineReminder)
      ) {
        return;
      }

      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;
      playReminderTone(AudioContextClass);
    }, [
      activeTimeReminder?.id,
      activeRoutineReminder?.reminderKey,
      reminderSettings.reminderSound,
    ]);

    // ----------------------------------------
    // RESTORE LOGIN SESSION
    // ----------------------------------------

    useEffect(() => {
      async function verifySession() {
        const savedToken = localStorage.getItem("dayflow_token");

        if (!savedToken) {
          localStorage.removeItem("dayflow_user");
          setAuthChecking(false);
          return;
        }

        try {
          const response = await fetch(`${API}/auth/me`, {
            headers: {
              Authorization: `Bearer ${savedToken}`,
            },
          });

          const data = await response.json();

          if (!response.ok || !data.user) {
            throw new Error("Session expired.");
          }

          localStorage.setItem(
            "dayflow_user",
            JSON.stringify(data.user)
          );

          setCurrentUser(data.user);
        } catch (error) {
          console.error("Session verification:", error);

          localStorage.removeItem("dayflow_token");
          localStorage.removeItem("dayflow_user");
          setCurrentUser(null);
        } finally {
          setAuthChecking(false);
        }
      }

      verifySession();
    }, []);

    // Keep server-side reminders aligned with this browser's local time zone.
    // Re-check on focus/return so travel or OS time-zone changes take effect
    // without requiring the user to sign out or reload the app.
    useEffect(() => {
      const accessToken = localStorage.getItem("dayflow_token");
      if (!currentUser || !accessToken) return;

      let lastSyncedTimeZone = "";
      let syncInProgress = false;

      const syncTimeZone = async () => {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!timeZone || timeZone === lastSyncedTimeZone || syncInProgress) {
          return;
        }

        syncInProgress = true;

        try {
          const response = await fetch(`${API}/auth/timezone`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ timeZone }),
          });

          if (!response.ok) {
            throw new Error(`Time zone sync failed (${response.status}).`);
          }

          lastSyncedTimeZone = timeZone;
        } catch (error) {
          console.error("Time zone sync:", error);
        } finally {
          syncInProgress = false;
        }
      };

      const syncWhenVisible = () => {
        if (document.visibilityState === "visible") syncTimeZone();
      };

      syncTimeZone();
      window.addEventListener("focus", syncTimeZone);
      document.addEventListener("visibilitychange", syncWhenVisible);

      return () => {
        window.removeEventListener("focus", syncTimeZone);
        document.removeEventListener("visibilitychange", syncWhenVisible);
      };
    }, [currentUser]);

    // ----------------------------------------
    // FETCH TASKS
    // ----------------------------------------
    // ----------------------------------------
  // SMART TIMER CLOCK
  // ----------------------------------------



    useEffect(() => {
      async function fetchTasks() {
        const savedToken = token();

        if (!savedToken) {
          setTasks([]);
          setTasksLoading(false);
          return;
        }

        try {
          setTasksLoading(true);
          setTaskError("");

          const response = await fetch(`${API}/tasks`, {
            headers: {
              Authorization: `Bearer ${savedToken}`,
            },
          });

          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.message || "Unable to load tasks.");
          }

          setTasks(
            (data.tasks || []).map((task) => ({
              ...task,
              id: task._id,
            }))
          );
        } catch (error) {
          console.error("Fetch tasks:", error);
          setTaskError(error.message);
        } finally {
          setTasksLoading(false);
        }
      }

      if (currentUser) {
        fetchTasks();
      } else {
        setTasks([]);
        setTasksLoading(false);
        setTaskError("");
      }
    }, [currentUser]);

    // ----------------------------------------
    // FETCH ROUTINES
    // ----------------------------------------

    useEffect(() => {
      async function fetchRoutines() {
        const savedToken = token();

        if (!savedToken) {
          setRoutines([]);
          setRoutinesLoading(false);
          return;
        }

        try {
          setRoutinesLoading(true);
          setRoutineError("");

          const response = await fetch(`${API}/routines`, {
            headers: {
              Authorization: `Bearer ${savedToken}`,
            },
          });

          const data = await response.json();

          if (!response.ok) {
            throw new Error(
              data.message || "Unable to load routines."
            );
          }

          setRoutines(
            (data.routines || []).map((routine) => ({
              ...routine,
              id: routine._id,
              completedDates: routine.completedDates || [],
            }))
          );
        } catch (error) {
          console.error("Fetch routines:", error);
          setRoutineError(error.message);
        } finally {
          setRoutinesLoading(false);
        }
      }

      if (currentUser) {
        fetchRoutines();
      } else {
        setRoutines([]);
        setRoutinesLoading(false);
        setRoutineError("");
      }
    }, [currentUser]);

    // ----------------------------------------
    // DERIVED DATA
    // ----------------------------------------

    const selectedTasks = useMemo(
      () =>
        tasks.filter(
          (task) => task.dueDate === selectedDateString
        ),
      [tasks, selectedDateString]
    );

    const completedTasks = selectedTasks.filter(
      (task) => task.completed
    ).length;

    const remainingTasks = selectedTasks.length - completedTasks;

    const progress = selectedTasks.length
      ? Math.round(
          (completedTasks / selectedTasks.length) * 100
        )
      : 0;

    const completedRoutines = routines.filter((routine) =>
      (routine.completedDates || []).includes(selectedDateString)
    ).length;

    const routineProgress = routines.length
      ? Math.round(
          (completedRoutines / routines.length) * 100
        )
      : 0;

    const allCompletedTasks = tasks.filter(
      (task) => task.completed
    ).length;

    const overallProgress = tasks.length
      ? Math.round((allCompletedTasks / tasks.length) * 100)
      : 0;

    const upcomingTasks = tasks.filter(
      (task) => !task.completed && task.dueDate > todayString
    );

    const overdueTasks = tasks.filter(
      (task) => !task.completed && task.dueDate < todayString
    );

    const filteredTasks = useMemo(() => {
      return tasks
        .filter((task) => {
          const matchesSearch = task.title
            .toLowerCase()
            .includes(search.toLowerCase());

          const matchesStatus =
            taskFilter === "All" ||
            (taskFilter === "Today" &&
              task.dueDate === todayString) ||
            (taskFilter === "Upcoming" &&
              task.dueDate > todayString) ||
            (taskFilter === "Completed" && task.completed);

          const matchesPriority =
            priorityFilter === "All" ||
            task.priority === priorityFilter;

          const matchesCategory =
            categoryFilter === "All" ||
            task.category === categoryFilter;

          return (
            matchesSearch &&
            matchesStatus &&
            matchesPriority &&
            matchesCategory
          );
        })
        .sort((a, b) => {
          if (sortBy === "priority") {
            const order = {
              High: 1,
              Medium: 2,
              Low: 3,
            };

            return (
              (order[a.priority] || 4) -
              (order[b.priority] || 4)
            );
          }

          if (sortBy === "created") {
            return (
              new Date(b.createdAt || 0) -
              new Date(a.createdAt || 0)
            );
          }

          return (a.dueDate || "").localeCompare(
            b.dueDate || ""
          );
        });
    }, [
      tasks,
      search,
      taskFilter,
      priorityFilter,
      categoryFilter,
      sortBy,
      todayString,
    ]);

    const monthLabel = selectedDate.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });

    const calendarDays = useMemo(() => {
      const year = selectedDate.getFullYear();
      const month = selectedDate.getMonth();

      const firstDay = new Date(year, month, 1).getDay();
      const totalDays = new Date(year, month + 1, 0).getDate();

      return [
        ...Array(firstDay).fill(null),
        ...Array.from({ length: totalDays }, (_, index) => index + 1),
      ];
    }, [selectedDate]);

    // ----------------------------------------
    // AUTHENTICATION ACTIONS
    // ----------------------------------------

    function handleAuthSuccess(data) {
      localStorage.setItem("dayflow_token", data.token);
      localStorage.setItem("dayflow_user", JSON.stringify(data.user));
      setCurrentUser(data.user);
    }

    async function handleLogout() {
      const currentToken = localStorage.getItem("dayflow_token");

      // Remove this browser endpoint from the current account before signing out.
      // Keep the browser's PushSubscription itself so another account can register it.
      if (currentToken && "serviceWorker" in navigator) {
        try {
          const registration = await navigator.serviceWorker.getRegistration();
          const subscription = await registration?.pushManager.getSubscription();

          if (subscription) {
            const controller = new AbortController();
            const timeoutId = window.setTimeout(() => controller.abort(), 2500);

            try {
              const response = await fetch(`${API}/push/unsubscribe`, {
                method: "DELETE",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${currentToken}`,
                },
                body: JSON.stringify({ endpoint: subscription.endpoint }),
                signal: controller.signal,
              });

              if (!response.ok) {
                console.warn("Unable to remove this account's push subscription.");
              }
            } finally {
              window.clearTimeout(timeoutId);
            }
          }
        } catch (error) {
          // Signing out must still work if push cleanup is unavailable.
          console.warn("Push subscription cleanup failed during logout:", error);
        }
      }

      localStorage.removeItem("dayflow_token");
      localStorage.removeItem("dayflow_user");

      setCurrentUser(null);
      setTasks([]);
      setRoutines([]);
      setSearch("");
      setActiveNav("Overview");
    }


function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);

  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }

  return outputArray;
}


// BROWSER PUSH NOTIFICATIONS

async function enablePushNotifications() {
  try {
    setPushLoading(true);
    setPushMessage("");

    if (!("Notification" in window)) {
      throw new Error("Your browser does not support notifications.");
    }

    if (!("serviceWorker" in navigator)) {
      throw new Error("Service workers are not supported.");
    }

    const publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;

    if (!publicKey) {
      throw new Error("VAPID public key is missing from frontend .env.");
    }

    const token = localStorage.getItem("dayflow_token");

    if (!token) {
      throw new Error("Please log in before enabling notifications.");
    }

    const permission = await Notification.requestPermission();
    setPushPermission(permission);

    if (permission !== "granted") {
      throw new Error("Notification permission was not granted.");
    }

    const registration = await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const response = await fetch(`${API}/push/subscribe`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(subscription),
    });

    const data = await response.json();

    if (!response.ok) {
      const message = response.status === 409
        ? "This browser's push subscription is still linked to another Dayflow account. Sign in to that account and log out while online, then return here and enable notifications again. Dayflow will not transfer subscriptions between accounts automatically."
        : data.message || "Unable to save push subscription.";

      throw new Error(message);
    }

    // Verify the complete server-to-browser Web Push path rather than
    // showing a local service-worker notification, which would not test delivery.
    const testResponse = await fetch(`${API}/push/test`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const testData = await testResponse.json();

    if (!testResponse.ok) {
      throw new Error(
        `Subscription saved, but the test push failed: ${testData.message || "Unable to deliver a test notification."}`
      );
    }

    setPushMessage(
      testData.message || "Push subscription saved and test notification sent."
    );
  } catch (error) {
    console.error("Enable notifications:", error);
    setPushMessage(error.message);
  } finally {
    setPushLoading(false);
  }
}


    // ----------------------------------------
    // TASK ACTIONS
    // ----------------------------------------
    

    // ----------------------------------------
    // SMART TIME COACH - FETCH AI SUGGESTIONS
    // ----------------------------------------

    async function fetchAiSuggestions() {
      if (aiLoading) return;

      setAiLoading(true);
      setAiError("");

      try {
        const response = await fetch(`${API}/ai/suggestions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token()}`,
          },
          body: JSON.stringify({}),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || "Unable to generate suggestions."
          );
        }

        setAiSuggestions(data.suggestions || []);
        setAiHasLoaded(true);

      } catch (error) {
        console.error("Smart Time Coach:", error);
        setAiError(error.message);

      } finally {
        setAiLoading(false);
      }
    }

    async function addTask(event) {
      event.preventDefault();

      if (!newTask.trim()) return;

      // Prevent creating tasks on previous days
      if (!newTaskDate || newTaskDate < todayString) {
        alert(
          "You cannot schedule tasks for previous days. Please select today or a future date."
        );

        setNewTaskDate(todayString);
        return;
      }

      try {
        const response = await fetch(`${API}/tasks`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token()}`,
          },
          body: JSON.stringify({
  title: newTask.trim(),
  category: "Personal",
  time: "",
  priority: newTaskPriority,
  dueDate: newTaskDate,
  estimatedDuration: newTaskEstimatedDuration
    ? Number(newTaskEstimatedDuration)
    : null,
}),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to create task.");
        }

        setTasks((previous) => [
          ...previous,
          {
            ...data.task,
            id: data.task._id,
          },
        ]);

        setNewTask("");
        setNewTaskEstimatedDuration("");
        setNewTaskDate(todayString);
        setNewTaskPriority("Medium");
        setShowAddTask(false);
      } catch (error) {
        console.error("Create task:", error);
        alert(error.message);
      }
    }

    async function notifyNextScheduledTask(completedTaskId) {
      if (!reminderSettings.nextTaskAlerts) return;
      if (typeof Notification === "undefined" || Notification.permission !== "granted") return;

      const nextTask = getNextScheduledTask(tasks, completedTaskId, new Date());
      if (!nextTask) return;

      const body = `${nextTask.title} is scheduled for ${nextTask.time} on ${nextTask.dueDate}.`;

      try {
        if ("serviceWorker" in navigator) {
          const registration = await navigator.serviceWorker.getRegistration();
          if (registration?.showNotification) {
            await registration.showNotification("Up next in Dayflow", {
              body,
              icon: "/favicon.svg",
              tag: `dayflow-next-task-${nextTask.id}`,
              data: { url: "/" },
            });
            return;
          }
        }

        new Notification("Up next in Dayflow", { body, icon: "/favicon.svg" });
      } catch (error) {
        console.warn("Unable to show next-task notification:", error);
      }
    }

    async function toggleTask(id) {
      const task = tasks.find((item) => item.id === id);

      if (!task) return;

      try {
        const response = await fetch(`${API}/tasks/${id}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token()}`,
          },
          body: JSON.stringify({
            completed: !task.completed,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to update task.");
        }

        setTasks((previous) =>
          previous.map((item) =>
            item.id === id
              ? { ...item, completed: data.task.completed }
              : item
          )
        );

        if (data.task.completed) {
          void notifyNextScheduledTask(id);
        }
      } catch (error) {
        console.error("Update task:", error);
        alert(error.message);
      }
    }

    // ----------------------------------------
  // SMART TIME COACH - TIMER ACTIONS
  // ----------------------------------------

  async function handleTimerAction(task, action) {
    const id = task.id;

    if (timerActionLoading[id]) return;

    setTimerActionLoading((previous) => ({
      ...previous,
      [id]: true,
    }));

    try {
      const response = await fetch(
        `${API}/tasks/${id}/timer/${action}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token()}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to update timer.");
      }

      setTasks((previous) =>
        previous.map((item) =>
          item.id === id
            ? {
                ...data.task,
                id: data.task._id,
              }
            : item
        )
      );

      
    } catch (error) {
      console.error("Timer action error:", error);
      alert(error.message);
    } finally {
      setTimerActionLoading((previous) => ({
        ...previous,
        [id]: false,
      }));
    }
  }

    async function deleteTask(id) {
      if (!window.confirm("Delete this task?")) return;

      try {
        const response = await fetch(`${API}/tasks/${id}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token()}`,
          },
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to delete task.");
        }

        setTasks((previous) =>
          previous.filter((task) => task.id !== id)
        );
      } catch (error) {
        console.error("Delete task:", error);
        alert(error.message);
      }
    }

    // ----------------------------------------
    // ROUTINE ACTIONS
    // ----------------------------------------

    async function addRoutine(event) {
      event.preventDefault();

      if (!newRoutine.trim()) return;

      try {
        const response = await fetch(`${API}/routines`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token()}`,
          },
          body: JSON.stringify({
            title: newRoutine.trim(),
            time: newRoutineTime,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to create routine.");
        }

        setRoutines((previous) => [
          ...previous,
          {
            ...data.routine,
            id: data.routine._id,
            completedDates: data.routine.completedDates || [],
          },
        ]);

        setNewRoutine("");
        setNewRoutineTime("");
        setShowAddRoutine(false);
      } catch (error) {
        console.error("Create routine:", error);
        alert(error.message);
      }
    }

    async function toggleRoutine(id) {
      const routine = routines.find((item) => item.id === id);

      if (!routine) return;

      const isCompleted = (routine.completedDates || []).includes(
        selectedDateString
      );

      try {
        const response = await fetch(`${API}/routines/${id}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token()}`,
          },
          body: JSON.stringify({
            date: selectedDateString,
            completed: !isCompleted,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to update routine.");
        }

        setRoutines((previous) =>
          previous.map((item) =>
            item.id === id
              ? {
                  ...data.routine,
                  id: data.routine._id,
                  completedDates: data.routine.completedDates || [],
                }
              : item
          )
        );
      } catch (error) {
        console.error("Update routine:", error);
        alert(error.message);
      }
    }

    async function deleteRoutine(id) {
      if (!window.confirm("Delete this routine?")) return;

      try {
        const response = await fetch(`${API}/routines/${id}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token()}`,
          },
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to delete routine.");
        }

        setRoutines((previous) =>
          previous.filter((routine) => routine.id !== id)
        );
      } catch (error) {
        console.error("Delete routine:", error);
        alert(error.message);
      }
    }

    // ----------------------------------------
    // CALENDAR HELPERS
    // ----------------------------------------

    function changeMonth(direction) {
      setSelectedDate(
        new Date(
          selectedDate.getFullYear(),
          selectedDate.getMonth() + direction,
          1
        )
      );
    }

    function selectNavigation(label) {
      setActiveNav(label);
      setSidebarOpen(false);
    }

    // ----------------------------------------
    // TASK ROW COMPONENT
    // ----------------------------------------

    function TaskRow({ task }) {
      const [timerNow, setTimerNow] = useState(Date.now());

  useEffect(() => {
    if (task.timerStatus !== "running") return;

    const interval = setInterval(() => {
      setTimerNow(Date.now());
    }, 1000);

    return () => clearInterval(interval);
  }, [task.timerStatus]);
    const isRunning = task.timerStatus === "running";
    const isPaused = task.timerStatus === "paused";
    const isCompleted = task.completed;

    const savedSeconds = task.totalTimeSpentSeconds || 0;

    const currentSessionSeconds =
      isRunning && task.lastTimerStartedAt
        ? Math.max(
            0,
            Math.floor(
              (timerNow - new Date(task.lastTimerStartedAt).getTime()) / 1000
            )
          )
        : 0;

    const totalSeconds = savedSeconds + currentSessionSeconds;

    const isLoading = Boolean(timerActionLoading[task.id]);

    return (
      <div className={`df-task-row ${isCompleted ? "is-complete" : ""}`}>
        <button
          className={`df-task-check ${isCompleted ? "checked" : ""}`}
          onClick={() => toggleTask(task.id)}
          aria-label={
            isCompleted ? "Mark incomplete" : "Complete task"
          }
          disabled={isRunning || isPaused}
          title={
            isRunning || isPaused
              ? "Stop the timer before completing this task"
              : ""
          }
        >
          {isCompleted && <Check size={14} />}
        </button>

        <div className="df-task-main">
          <strong>{task.title}</strong>

          <div className="df-task-meta">
            <span>{task.category || "Personal"}</span>
            <span className="df-meta-dot" />
            <span>{formatShortDate(task.dueDate)}</span>

            {task.time && (
              <>
                <span className="df-meta-dot" />
                <span>
                  <Clock3 size={12} />
                  {task.time}
                </span>
              </>
            )}
          </div>

          {/* SMART TIME COACH TIMER */}
          {!isCompleted && (
            <div className="df-task-timer">
              <div className="df-task-timer-info">
                <Clock3 size={16} />

                <strong>
                  {formatTimerDuration(totalSeconds)}
                </strong>

                <span>
                  {isRunning
                    ? "Timer running"
                    : isPaused
                      ? "Timer paused"
                      : totalSeconds > 0
                        ? "Time tracked"
                        : "Track your time"}
                </span>
              </div>

              <div className="df-task-timer-controls">
                {task.timerStatus === "idle" || !task.timerStatus ? (
                  <button
                    type="button"
                    onClick={() => handleTimerAction(task, "start")}
                    disabled={isLoading}
                  >
                    <Play size={13} />
                    Start
                  </button>
                ) : isRunning ? (
                  <button
                    type="button"
                    onClick={() => handleTimerAction(task, "pause")}
                    disabled={isLoading}
                  >
                    <Pause size={13} />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleTimerAction(task, "resume")}
                    disabled={isLoading}
                  >
                    <Play size={13} />
                    Resume
                  </button>
                )}

                {(isRunning || isPaused) && (
                  <button
                    type="button"
                    className="df-timer-stop"
                    onClick={() => handleTimerAction(task, "stop")}
                    disabled={isLoading}
                  >
                    <Square size={12} />
                    Stop
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <span
          className={`df-priority ${
            (task.priority || "Medium").toLowerCase()
          }`}
        >
          {task.priority || "Medium"}
        </span>

        <button
          className="df-icon-action"
          onClick={() => deleteTask(task.id)}
          aria-label="Delete task"
          title="Delete task"
        >
          <Trash2 size={16} />
        </button>
      </div>
    );
  }

    // ----------------------------------------
    // LOADING AND AUTH
    // ----------------------------------------

    if (authChecking) {
      return (
        <div className="df-loading-screen">
          <div className="df-loading-mark">
            <Leaf size={25} />
          </div>
          <h2>Getting things ready</h2>
          <p>Restoring your Dayflow workspace...</p>

{/* SMART TIME COACH - ESTIMATED TIME REMINDER */}


        </div>
      );
    }

    if (!currentUser) {
      return <Auth onAuthSuccess={handleAuthSuccess} />;
    }

    // ----------------------------------------
    // PAGE: OVERVIEW
    // ----------------------------------------

    

  function OverviewPage() {
    const firstName = currentUser.name.split(" ")[0];
    const now = new Date();
    const hour = now.getHours();

    const greeting =
      hour < 12
        ? "Good morning"
        : hour < 17
        ? "Good afternoon"
        : hour < 21
        ? "Good evening"
        : "Time to unwind";

    const thoughts = [
      {
        quote: "You don't have to see the whole staircase. Just take the first step.",
        theme: "COURAGE & BEGINNINGS",
        reflection: "Start where you are. Small beginnings can lead to meaningful changes.",
      },
      {
        quote: "Consistency is built on the days when motivation is nowhere to be found.",
        theme: "DISCIPLINE & CONSISTENCY",
        reflection: "You don't need a perfect day. Just keep showing up for yourself.",
      },
      {
        quote: "Your pace is your own. Growth is not a race.",
        theme: "PATIENCE & GROWTH",
        reflection: "Give yourself the time and space you need to become who you want to be.",
      },
      {
        quote: "A little progress each day adds up to remarkable results.",
        theme: "PROGRESS & PURPOSE",
        reflection: "Celebrate the small things. They are part of the bigger picture.",
      },
      {
        quote: "Believe you can, and you're already halfway there.",
        theme: "SELF-BELIEF",
        reflection: "Trust your ability to learn, adapt and keep moving forward.",
      },
      {
        quote: "Rest is not a reward for finishing everything. It is part of living well.",
        theme: "BALANCE & WELLBEING",
        reflection: "You deserve care and rest even on your unfinished days.",
      },
      {
        quote: "Be proud of how far you've come, even if you are not where you want to be.",
        theme: "SELF-APPRECIATION",
        reflection: "Your journey deserves recognition, not constant comparison.",
      },
    ];

    const todayThought = thoughts[now.getDay()];

    const morningHabits = [
      {
        title: "Hydrate before anything else",
        description: "Start your morning with a glass of water.",
      },
      {
        title: "Give your body a gentle start",
        description: "Stretch, walk or move for five minutes.",
      },
      {
        title: "Practice gratitude",
        description: "Think of three things you appreciate today.",
      },
      {
        title: "Set one intention",
        description: "Decide how you want to feel and approach today.",
      },
    ];

    const eveningHabits = [
      {
        title: "Step away from screens",
        description: "Give your mind a little quiet time before bed.",
      },
      {
        title: "Reflect without judging",
        description: "Think of one thing that went well today.",
      },
      {
        title: "Prepare for tomorrow",
        description: "Make one small decision that will ease your morning.",
      },
      {
        title: "Let the day go",
        description: "Release what you couldn't finish. Tomorrow is another chance.",
      },
    ];

    return (
      <div className="df-wellness-overview">

        {/* WELCOME */}
        <section className="df-welcome-section">
          <div>
            <span className="df-eyebrow">A LITTLE SPACE FOR YOURSELF</span>
            <h1>{greeting}, {firstName}.</h1>
            <p>
              Take a moment for yourself. Make today meaningful in your own way.
            </p>
          </div>

          <div className="df-welcome-date">
            <CalendarDays size={17} />
            <span>{formatReadableDate(now)}</span>
          </div>
        </section>

        {/* THOUGHT OF THE DAY */}
        <section className="df-thought-card">
          <div className="df-thought-content">
            <div className="df-thought-label">
              <Sparkles size={16} />
              THOUGHT OF THE DAY
            </div>

            <span className="df-thought-theme">{todayThought.theme}</span>

            <h2>“{todayThought.quote}”</h2>

            <p>{todayThought.reflection}</p>
          </div>

          <div className="df-thought-decoration">
            <Sparkles size={54} />
          </div>
        </section>

        {/* MORNING AND EVENING HABITS */}
        <section className="df-wellness-habits-grid">

          <div className="df-wellness-card df-morning-card">
            <div className="df-wellness-card-heading">
              <div className="df-wellness-icon morning-icon">
                <Sun size={21} />
              </div>

              <div>
                <span className="df-eyebrow">A FRESH BEGINNING</span>
                <h2>Your morning reset</h2>
                <p>Give yourself a gentle start.</p>
              </div>
            </div>

            <div className="df-wellness-habit-list">
              {morningHabits.map((habit, index) => (
                <div className="df-wellness-habit" key={habit.title}>
                  <span className="df-wellness-habit-number">
                    0{index + 1}
                  </span>

                  <div>
                    <strong>{habit.title}</strong>
                    <p>{habit.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="df-wellness-card df-evening-card">
            <div className="df-wellness-card-heading">
              <div className="df-wellness-icon evening-icon">
                <Sparkles size={21} />
              </div>

              <div>
                <span className="df-eyebrow">A PEACEFUL FINISH</span>
                <h2>Your evening wind-down</h2>
                <p>Make space for a calmer mind.</p>
              </div>
            </div>

            <div className="df-wellness-habit-list">
              {eveningHabits.map((habit, index) => (
                <div className="df-wellness-habit" key={habit.title}>
                  <span className="df-wellness-habit-number">
                    0{index + 1}
                  </span>

                  <div>
                    <strong>{habit.title}</strong>
                    <p>{habit.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </section>

        {/* MINDFUL PAUSE */}
        <section className="df-mindful-card">
          <div className="df-mindful-icon">
            <Sparkles size={23} />
          </div>

          <div className="df-mindful-content">
            <span className="df-eyebrow">A MOMENT FOR YOU</span>
            <h2>Pause. Breathe. Begin again.</h2>
            <p>
              Relax your shoulders, take a slow breath and give yourself
              permission to move at your own pace.
            </p>
          </div>
        </section>

        {/* EXISTING ROUTINES LINK */}
        <section className="df-wellness-footer">
          <div>
            <strong>Want to build habits of your own?</strong>
            <p>Explore and manage your personal daily routines.</p>
          </div>

          <button
            className="df-wellness-footer-button"
            onClick={() => selectNavigation("Daily Routine")}
          >
            Explore routines <ArrowUpRight size={16} />
          </button>
        </section>

      </div>
    );
  }






  function SmartTimeCoachPage() {
    const categories = {
      priority: "PRIORITY",
      scheduling: "SCHEDULING",
      focus: "FOCUS",
      balance: "BALANCE",
    };

    const acceptedCount = Object.values(aiSuggestionStatus)
      .filter(status => status === "accepted").length;

    const visibleSuggestions = aiSuggestions
      .map((suggestion, index) => ({ suggestion, index }))
      .filter(({ index }) => aiSuggestionStatus[index] !== "dismissed");

    return (
      <div className="df-lab-page">

        {/* AI HERO */}
        <section className="df-lab-hero">
          <div className="df-lab-hero-content">
            <span className="df-lab-eyebrow">
              <Sparkles size={15} />
              DAYFLOW INTELLIGENCE
            </span>

            <h1>
              Your productivity,
              <span> reimagined.</span>
            </h1>

            <p>
              Discover patterns. Make smarter decisions.
              Find your flow with personalized AI guidance.
            </p>

            <div className="df-lab-hero-tags">
              <span>TASK ANALYSIS</span>
              <span>SMART INSIGHTS</span>
            </div>
          </div>

          <div className={`df-lab-orb-area ${aiLoading ? "is-analyzing" : ""}`}>

    <div className="df-lab-intelligence-field">

      <div className="df-lab-field-core"></div>

      <div className="df-lab-strand strand-one"></div>
      <div className="df-lab-strand strand-two"></div>
      <div className="df-lab-strand strand-three"></div>

      <div className="df-lab-field-particle particle-one"></div>
      <div className="df-lab-field-particle particle-two"></div>
      <div className="df-lab-field-particle particle-three"></div>

    </div>

    <span className="df-lab-orb-label">
      {aiLoading
        ? "ANALYZING YOUR TASKS"
        : aiHasLoaded
        ? "INSIGHTS READY"
        : "AI READY"}
    </span>

  </div>

          <div className="df-lab-hero-bottom">
            <span className="df-lab-status-dot"></span>
            Your personal productivity space
          </div>
        </section>

        {/* PRODUCTIVITY SIGNALS */}
        <section className="df-lab-signals">

          <div className="df-lab-section-title">
            <div>
              <span className="df-lab-eyebrow">
                YOUR PRODUCTIVITY SIGNALS
              </span>
              <h2>A little insight goes a long way.</h2>
            </div>
          </div>

          <div className="df-lab-stat-grid">

            <div className="df-lab-stat-card">
              <div className="df-lab-stat-icon insight-icon">
                <Sparkles size={20} />
              </div>
              <div>
                <span>INSIGHTS GENERATED</span>
                <strong>{aiSuggestions.length.toString().padStart(2, "0")}</strong>
                <small>Suggestions from your AI coach</small>
              </div>
            </div>

            <div className="df-lab-stat-card">
              <div className="df-lab-stat-icon accepted-icon">
                <Check size={20} />
              </div>
              <div>
                <span>INSIGHTS ACCEPTED</span>
                <strong>{acceptedCount.toString().padStart(2, "0")}</strong>
                <small>Suggestions you chose to accept</small>
              </div>
            </div>

          </div>
        </section>

        {/* AI RECOMMENDATIONS */}
        <section className="df-lab-insights">

          <div className="df-lab-insights-heading">
            <div>
              <span className="df-lab-eyebrow">
                PERSONALIZED FOR YOUR WORKLOAD
              </span>
              <h2>Insights discovered.</h2>
              <p>
                Ideas to help you work with more clarity and intention.
              </p>
            </div>

            <button
              className="df-lab-generate"
              onClick={fetchAiSuggestions}
              disabled={aiLoading}
            >
              <Sparkles size={16} />
              {aiLoading ? "Analyzing..." : "Generate new insights"}
            </button>
          </div>

          {aiLoading && (
            <div className="df-lab-message">
              <Sparkles size={22} />
              <p>Your AI coach is analyzing your tasks...</p>
            </div>
          )}

          {aiError && (
            <div className="df-lab-error">{aiError}</div>
          )}

          {!aiLoading && !aiError && !aiHasLoaded && (
            <div className="df-lab-empty">
              <div className="df-lab-empty-icon">
                <Sparkles size={28} />
              </div>
              <h3>Your next breakthrough starts here.</h3>
              <p>
                Generate your first set of insights and discover
                new ways to approach your workload.
              </p>
            </div>
          )}

          {!aiLoading && aiHasLoaded && visibleSuggestions.length === 0 && (
            <div className="df-lab-empty">
              <div className="df-lab-empty-icon">
                <Sparkles size={28} />
              </div>
              <h3>That's all for now.</h3>
              <p>
                Your dismissed insights are out of the way.
                Generate fresh suggestions whenever you like.
              </p>
            </div>
          )}

          <div className="df-lab-insight-grid">
            {visibleSuggestions.map(({ suggestion, index }) => (
              <article
                className="df-lab-insight-card"
                key={`${suggestion.title}-${index}`}
              >
                <div className="df-lab-card-top">
                  <span className={`df-lab-category ${suggestion.type || ""}`}>
                    {categories[suggestion.type] || "INSIGHT"}
                  </span>

                  <span className="df-lab-card-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>

                <h3>{suggestion.title}</h3>

                <p className="df-lab-reason">
                  {suggestion.reason}
                </p>

                <div className="df-lab-action">
                  <span>AN IDEA TO EXPLORE</span>
                  <p>{suggestion.action}</p>
                </div>

                <div className="df-lab-card-actions">
                  <button
                    className="df-lab-accept"
                    onClick={() =>
                      setAiSuggestionStatus(prev => ({
                        ...prev,
                        [index]: "accepted"
                      }))
                    }
                  >
                    <Check size={15} />
                    {aiSuggestionStatus[index] === "accepted"
                      ? "Accepted"
                      : "Accept insight"}
                  </button>

                  <button
                    className="df-lab-dismiss"
                    onClick={() =>
                      setAiSuggestionStatus(prev => ({
                        ...prev,
                        [index]: "dismissed"
                      }))
                    }
                  >
                    Dismiss
                  </button>
                </div>

                {aiSuggestionStatus[index] === "accepted" && (
                  <div className="df-lab-accepted-note">
                    <Check size={13} />
                    You've accepted this suggestion. No changes
                    have been made to your schedule.
                  </div>
                )}
              </article>
            ))}
          </div>

        </section>

        {/* USER CONTROL */}
        <section className="df-lab-control">
          <ShieldCheck size={20} />
          <div>
            <strong>You are always in control.</strong>
            <p>
              Your AI coach offers ideas, not instructions.
              Your tasks and schedule remain yours to manage.
            </p>
          </div>
        </section>

      </div>
    );
  }




    // ----------------------------------------
    // PAGE: MY TASKS
    // ----------------------------------------

    
  function TasksPage() {
    const filterCounts = {
      All: tasks.length,
      Today: tasks.filter((task) => task.dueDate === todayString).length,
      Upcoming: upcomingTasks.length,
      Completed: allCompletedTasks,
    };

    const pendingTasks = tasks.length - allCompletedTasks;

    return (
      <div className="df-tasks-page">
        <div className="df-tasks-heading">
          <div>
            <span className="df-eyebrow">YOUR WORKSPACE / TASKS</span>
            <h1>My tasks</h1>
            <p>
              A thoughtful space to organise your priorities and keep moving
              forward.
            </p>
          </div>

          <button
            className="df-tasks-create"
            onClick={() => {
              setNewTaskDate(
                selectedDateString < todayString
                  ? todayString
                  : selectedDateString
              );
              setShowAddTask(true);
            }}
          >
            <Plus size={17} />
            Create task
          </button>
        </div>

        <section className="df-tasks-summary">
          <div className="df-tasks-summary-main">
            <div>
              <span className="df-tasks-summary-label">YOUR TASK OVERVIEW</span>
              <h2>Small steps. Real progress.</h2>
              <p>
                You have {pendingTasks} {pendingTasks === 1 ? "task" : "tasks"}{" "}
                left to complete.
              </p>
            </div>

            <div className="df-tasks-summary-progress">
              <div
                className="df-tasks-summary-ring"
                style={{
                  "--progress": `${overallProgress}%`,
                }}
              >
                <div>
                  <strong>{overallProgress}%</strong>
                  <span>complete</span>
                </div>
              </div>
            </div>
          </div>

          <div className="df-tasks-summary-stats">
            <div>
              <span>Total tasks</span>
              <strong>{tasks.length}</strong>
            </div>
            <div>
              <span>Completed</span>
              <strong>{allCompletedTasks}</strong>
            </div>
            <div>
              <span>Remaining</span>
              <strong>{pendingTasks}</strong>
            </div>
            <div>
              <span>Overdue</span>
              <strong>{overdueTasks.length}</strong>
            </div>
          </div>
        </section>

        <section className="df-tasks-board">
          <div className="df-tasks-board-heading">
            <div>
              <span className="df-eyebrow">STAY ORGANISED</span>
              <h2>Your task list</h2>
              <p>Find, prioritise and manage everything on your list.</p>
            </div>

            <div className="df-tasks-result-count">
              {filteredTasks.length}{" "}
              {filteredTasks.length === 1 ? "task" : "tasks"}
            </div>
          </div>

          <div className="df-tasks-search">
            <Search size={17} />
            <input
              type="text"
              placeholder="Search your tasks..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className="df-tasks-filter-area">
            <div className="df-tasks-filter-tabs">
              {["All", "Today", "Upcoming", "Completed"].map((filter) => (
                <button
                  key={filter}
                  type="button"
                  className={taskFilter === filter ? "active" : ""}
                  onClick={() => setTaskFilter(filter)}
                >
                  {filter}
                  <span>{filterCounts[filter]}</span>
                </button>
              ))}
            </div>

            <div className="df-tasks-filter-selects">
              <select
                value={priorityFilter}
                onChange={(event) => setPriorityFilter(event.target.value)}
                aria-label="Filter by priority"
              >
                <option value="All">All priorities</option>
                <option value="High">High priority</option>
                <option value="Medium">Medium priority</option>
                <option value="Low">Low priority</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                aria-label="Filter by category"
              >
                <option value="All">All categories</option>
                {[
                  ...new Set(
                    tasks.map((task) => task.category).filter(Boolean)
                  ),
                ].map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
                aria-label="Sort tasks"
              >
                <option value="date">Due date</option>
                <option value="priority">Priority</option>
                <option value="created">Recently added</option>
              </select>
            </div>
          </div>

          <div className="df-tasks-list-heading">
            <span>TASK DETAILS</span>
            <span>PRIORITY</span>
            <span>ACTIONS</span>
          </div>

          {tasksLoading ? (
            <div className="df-tasks-empty">
              <div className="df-tasks-empty-icon">
                <Clock3 size={23} />
              </div>
              <strong>Loading your tasks</strong>
              <p>Your task list will be ready in a moment.</p>
            </div>
          ) : taskError ? (
            <div className="df-tasks-empty">
              <div className="df-tasks-empty-icon">
                <X size={23} />
              </div>
              <strong>Couldn't load your tasks</strong>
              <p>{taskError}</p>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="df-tasks-empty">
              <div className="df-tasks-empty-icon">
                <CheckSquare size={23} />
              </div>
              <strong>
                {tasks.length === 0
                  ? "Your task list starts here."
                  : "No matching tasks found."}
              </strong>
              <p>
                {tasks.length === 0
                  ? "Create your first task and give your plans a place to begin."
                  : "Try adjusting your search or filters to find what you're looking for."}
              </p>

              {tasks.length === 0 ? (
                <button
                  className="df-tasks-empty-button"
                  onClick={() => {
                    setNewTaskDate(todayString);
                    setShowAddTask(true);
                  }}
                >
                  <Plus size={16} />
                  Create your first task
                </button>
              ) : (
                <button
                  className="df-tasks-empty-button"
                  onClick={() => {
                    setSearch("");
                    setTaskFilter("All");
                    setPriorityFilter("All");
                    setCategoryFilter("All");
                    setSortBy("date");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="df-tasks-list">
              {filteredTasks.map((task) => (
                <TaskRow key={task.id} task={task} />
              ))}
            </div>
          )}

          {!tasksLoading && !taskError && filteredTasks.length > 0 && (
            <div className="df-tasks-footer">
              Showing {filteredTasks.length} of {tasks.length} tasks
            </div>
          )}
        </section>
      </div>
    );
  }


    // ----------------------------------------
    // PAGE: DAILY ROUTINE
    // ----------------------------------------

    
  function RoutinePage() {
    const remainingRoutines = Math.max(
      routines.length - completedRoutines,
      0
    );

    return (
      <div className="df-routine-page">
        {/* Page heading */}
        <div className="df-routine-heading">
          <div>
            <span className="df-eyebrow">YOUR PERSONAL HABITS</span>
            <h1>Daily routine</h1>
            <p>
              Build a rhythm that supports the person you want to become.
            </p>
          </div>

          <button
            className="df-primary-button df-routine-add-button"
            onClick={() => setShowAddRoutine(true)}
          >
            <Plus size={17} />
            Add routine
          </button>
        </div>

        {/* Daily progress section */}
        <section className="df-routine-hero">
          <div className="df-routine-hero-content">
            <span className="df-routine-hero-label">
              YOUR DAILY COMMITMENT
            </span>

            <h2>Small habits.<br />Meaningful progress.</h2>

            <p>
              A little consistency every day goes a long way.
            </p>

            <div className="df-routine-date">
              <CalendarDays size={15} />
              {formatReadableDate(new Date())}
            </div>
          </div>

          <div className="df-routine-progress-area">
            <div
              className="df-routine-progress-ring"
              style={{
                "--routine-progress": `${routineProgress}%`,
              }}
            >
              <div className="df-routine-progress-inner">
                <strong>{routineProgress}%</strong>
                <span>completed</span>
              </div>
            </div>

            <span className="df-routine-progress-caption">
              Daily progress
            </span>
          </div>
        </section>

        {/* Routine statistics */}
        <section className="df-routine-stats">
          <div className="df-routine-stat">
            <div className="df-routine-stat-icon">
              <Target size={19} />
            </div>
            <div>
              <span>Total habits</span>
              <strong>{routines.length}</strong>
            </div>
          </div>

          <div className="df-routine-stat">
            <div className="df-routine-stat-icon completed">
              <Check size={19} />
            </div>
            <div>
              <span>Completed</span>
              <strong>{completedRoutines}</strong>
            </div>
          </div>

          <div className="df-routine-stat">
            <div className="df-routine-stat-icon remaining">
              <Clock3 size={19} />
            </div>
            <div>
              <span>Remaining</span>
              <strong>{remainingRoutines}</strong>
            </div>
          </div>
        </section>

        {/* Habits list */}
        <section className="df-card df-routine-workspace">
          <div className="df-routine-workspace-header">
            <div>
              <span className="df-eyebrow">STAY CONSISTENT</span>
              <h2>Your habits</h2>
              <p>
                {completedRoutines} of {routines.length} habits completed today
              </p>
            </div>

            <div className="df-routine-count">
              {routines.length} {routines.length === 1 ? "habit" : "habits"}
            </div>
          </div>

          {routinesLoading ? (
            <div className="df-routine-message">
              <div className="df-routine-message-icon">
                <Clock3 size={22} />
              </div>
              <strong>Loading your routines</strong>
              <p>Your daily habits will appear here shortly.</p>
            </div>
          ) : routineError ? (
            <div className="df-routine-message df-routine-error">
              <strong>Couldn't load your routines</strong>
              <p>{routineError}</p>
            </div>
          ) : routines.length === 0 ? (
            <div className="df-routine-empty">
              <div className="df-routine-empty-icon">
                <Sun size={27} />
              </div>

              <h3>Make space for better habits.</h3>
              <p>
                Start with one small habit and build a routine
                that works for your day.
              </p>

              <button
                className="df-primary-button"
                onClick={() => setShowAddRoutine(true)}
              >
                <Plus size={16} />
                Create your first routine
              </button>
            </div>
          ) : (
            <div className="df-routine-list">
              {routines.map((routine, index) => {
                const done = (routine.completedDates || []).includes(
                  selectedDateString
                );

                return (
                  <div
                    className={`df-routine-item ${done ? "is-completed" : ""}`}
                    key={routine.id}
                  >
                    <button
                      className={`df-routine-check ${done ? "checked" : ""}`}
                      onClick={() => toggleRoutine(routine.id)}
                      aria-label={
                        done
                          ? "Mark routine as incomplete"
                          : "Mark routine as completed"
                      }
                    >
                      {done && <Check size={15} />}
                    </button>

                    <div className="df-routine-item-number">
                      {String(index + 1).padStart(2, "0")}
                    </div>

                    <div className="df-routine-item-icon">
                      <Sun size={19} />
                    </div>

                    <div className="df-routine-item-info">
                      <strong className={done ? "done-text" : ""}>
                        {routine.title}
                      </strong>

                      <span>
                        <Clock3 size={13} />
                        {routine.time || "No preferred time"}
                      </span>
                    </div>

                    <span
                      className={`df-routine-item-status ${
                        done ? "completed" : ""
                      }`}
                    >
                      <span className="df-routine-status-dot" />
                      {done ? "Completed" : "Pending"}
                    </span>

                    <button
                      className="df-routine-delete"
                      onClick={() => deleteRoutine(routine.id)}
                      aria-label="Delete routine"
                      title="Delete routine"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {!routinesLoading && !routineError && routines.length > 0 && (
            <div className="df-routine-workspace-footer">
              <span>
                <CircleCheck size={15} />
                {completedRoutines === routines.length
                  ? "You've completed all your habits for today."
                  : "Every small step counts. Keep going at your own pace."}
              </span>
            </div>
          )}
        </section>
      </div>
    );
  }


    // ----------------------------------------
    // PAGE: CALENDAR
    // ----------------------------------------

    



  function CalendarPage() {
    const year = selectedDate.getFullYear();
    const monthIndex = selectedDate.getMonth();
    const month = String(monthIndex + 1).padStart(2, "0");
    const monthPrefix = `${year}-${month}`;

    const monthlyTasks = tasks.filter(
      (task) => task.dueDate && task.dueDate.startsWith(monthPrefix)
    );

    const monthlyCompleted = monthlyTasks.filter(
      (task) => task.completed
    ).length;

    const monthlyPending = monthlyTasks.length - monthlyCompleted;

    const monthlyProgress = monthlyTasks.length
      ? Math.round((monthlyCompleted / monthlyTasks.length) * 100)
      : 0;

    const upcomingTasks = tasks
      .filter(
        (task) =>
          task.dueDate &&
          task.dueDate >= todayString &&
          !task.completed
      )
      .sort((a, b) => {
        const dateCompare = a.dueDate.localeCompare(b.dueDate);
        if (dateCompare !== 0) return dateCompare;
        return (a.time || "").localeCompare(b.time || "");
      })
      .slice(0, 5);

    const formatTaskDate = (dateString) => {
      const [y, m, d] = dateString.split("-").map(Number);
      return new Date(y, m - 1, d).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
    };

    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    
  const renderCalendarDays = (mini = false) =>
    calendarDays.map((day, index) => {
      const date = day
        ? new Date(year, monthIndex, day)
        : null;

      const dateString = date ? formatDate(date) : "";

      const dayTasks = tasks.filter(
        (task) => task.dueDate === dateString
      );

      const completedCount = dayTasks.filter(
        (task) => task.completed
      ).length;

      const dayProgress = dayTasks.length
        ? Math.round((completedCount / dayTasks.length) * 100)
        : 0;

      const isToday = dateString === todayString;
      const isSelected = dateString === selectedDateString;

      const progressClass =
        dayTasks.length === 0
          ? "no-progress"
          : dayProgress === 100
          ? "progress-complete"
          : dayProgress >= 67
          ? "progress-high"
          : dayProgress >= 34
          ? "progress-medium"
          : "progress-low";

      return (
        <button
          key={`${mini ? "mini" : "main"}-${index}`}
          disabled={!day}
          className={[
            mini ? "df-pro-mini-day" : "df-pro-day",
            !day ? "empty" : "",
            isToday ? "today" : "",
            isSelected ? "selected" : "",
            progressClass,
          ].join(" ")}
          onClick={() => {
            if (date) setSelectedDate(date);
          }}
        >
          {day && (
            <>
              <span className="df-pro-day-number">{day}</span>

              {!mini && (
                <div className="df-pro-day-tasks">
                  {dayTasks.slice(0, 2).map((task) => (
                    <div
                      key={task.id}
                      className={[
                        "df-pro-task-chip",
                        task.completed ? "completed" : "",
                      ].join(" ")}
                      title={task.title}
                    >
                      <span className="df-pro-task-dot" />
                      <span>{task.title}</span>
                    </div>
                  ))}

                  {dayTasks.length > 2 && (
                    <span className="df-pro-more-tasks">
                      +{dayTasks.length - 2} more
                    </span>
                  )}
                </div>
              )}

              {mini && dayTasks.length > 0 && (
                <span className="df-pro-mini-dot" />
              )}
            </>
          )}
        </button>
      );
    });


    return (
      <div className="df-pro-calendar-page">

        {/* PAGE HEADER */}

        <div className="df-pro-page-heading">
          <div>
            <span className="df-eyebrow">PLAN WITH PURPOSE</span>
            <h1>Your calendar</h1>
            <p>
              Organize your commitments and make every day count.
            </p>
          </div>

          <button
            className="df-secondary-button"
            onClick={() => setSelectedDate(new Date())}
          >
            Today
          </button>
        </div>

        {/* CALENDAR TOOLBAR */}

        <div className="df-pro-toolbar">
          <div className="df-pro-month-heading">
            <h2>{monthLabel}</h2>
            <span>
              {monthlyTasks.length} scheduled tasks this month
            </span>
          </div>

          <div className="df-pro-toolbar-actions">
            <button
              className="df-pro-nav-button"
              onClick={() => changeMonth(-1)}
              aria-label="Previous month"
            >
              <ChevronLeft size={19} />
            </button>

            <button
              className="df-pro-nav-button"
              onClick={() => changeMonth(1)}
              aria-label="Next month"
            >
              <ChevronRight size={19} />
            </button>
          </div>
        </div>

        {/* MAIN WORKSPACE */}

        <div className="df-pro-workspace">

          {/* MAIN MONTHLY CALENDAR */}

          <section className="df-pro-calendar-card">

            <div className="df-pro-weekdays">
              {weekdays.map((day) => (
                <div key={day}>{day}</div>
              ))}
            </div>

            <div className="df-pro-calendar-grid">
              {renderCalendarDays(false)}
            </div>

            <div className="df-pro-calendar-legend">
              <span>
                <i className="legend-today" /> Today
              </span>
              <span>
                <i className="legend-selected" /> Selected day
              </span>
              <span>
                <i className="legend-task" /> Scheduled task
              </span>
            </div>
          </section>

          {/* RIGHT SIDEBAR */}

          <aside className="df-pro-sidebar">

            {/* MINI CALENDAR */}

            <section className="df-pro-side-card">
              <div className="df-pro-side-title">
                <h3>Quick navigation</h3>
                <span>{monthLabel}</span>
              </div>

              <div className="df-pro-mini-weekdays">
                {weekdays.map((day) => (
                  <span key={day}>{day.charAt(0)}</span>
                ))}
              </div>

              <div className="df-pro-mini-grid">
                {renderCalendarDays(true)}
              </div>
            </section>

            {/* MONTHLY PROGRESS */}

            <section className="df-pro-side-card">
              <div className="df-pro-side-title">
                <h3>Monthly progress</h3>
                <span>{monthlyProgress}%</span>
              </div>

              <div className="df-pro-progress-content">
                <div
                  className="df-pro-progress-ring"
                  style={{
                    "--progress": `${monthlyProgress}%`,
                  }}
                >
                  <div>
                    <strong>{monthlyProgress}%</strong>
                    <small>Completed</small>
                  </div>
                </div>

                <div className="df-pro-progress-stats">
                  <div>
                    <span className="stat-dot total" />
                    <span>Total tasks</span>
                    <strong>{monthlyTasks.length}</strong>
                  </div>

                  <div>
                    <span className="stat-dot completed" />
                    <span>Completed</span>
                    <strong>{monthlyCompleted}</strong>
                  </div>

                  <div>
                    <span className="stat-dot pending" />
                    <span>Remaining</span>
                    <strong>{monthlyPending}</strong>
                  </div>
                </div>
              </div>

              <div className="df-pro-progress-track">
                <span style={{ width: `${monthlyProgress}%` }} />
              </div>
            </section>

            {/* UPCOMING TASKS */}

            <section className="df-pro-side-card">
              <div className="df-pro-side-title">
                <h3>Upcoming tasks</h3>
                <span>{upcomingTasks.length}</span>
              </div>

              {upcomingTasks.length === 0 ? (
                <div className="df-pro-empty">
                  <Circle size={20} />
                  <p>No upcoming tasks. You're all caught up!</p>
                </div>
              ) : (
                <div className="df-pro-upcoming-list">
                  {upcomingTasks.map((task) => (
                    <div
                      className="df-pro-upcoming-item"
                      key={task.id}
                    >
                      <span className="df-pro-upcoming-indicator" />

                      <div>
                        <strong>{task.title}</strong>
                        <small>
                          {formatTaskDate(task.dueDate)}
                          {" · "}
                          {task.time || "Anytime"}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* SELECTED DAY */}

            <section className="df-pro-side-card">
              <div className="df-pro-side-title">
                <h3>Selected day</h3>
                <span>{selectedTasks.length} tasks</span>
              </div>

              <h2 className="df-pro-selected-date">
                {selectedDate.toLocaleDateString("en-US", {
                  month: "long",
                  day: "numeric",
                })}
              </h2>

              <p className="df-pro-selected-weekday">
                {selectedDate.toLocaleDateString("en-US", {
                  weekday: "long",
                  year: "numeric",
                })}
              </p>

              {selectedTasks.length === 0 ? (
                <div className="df-pro-empty">
                  <p>Nothing scheduled for this day.</p>
                </div>
              ) : (
                <div className="df-pro-selected-tasks">
                  {selectedTasks.map((task) => (
                    <div
                      className="df-pro-selected-task"
                      key={task.id}
                    >
                      <span
                        className={
                          task.completed
                            ? "df-pro-check completed"
                            : "df-pro-check"
                        }
                      >
                        {task.completed ? <Check size={13} /> : null}
                      </span>

                      <div>
                        <strong>{task.title}</strong>
                        <small>
                          {task.time || "Anytime"}
                          {" · "}
                          {task.category || "Personal"}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                className="df-primary-button df-pro-add-button"
                disabled={selectedDateString < todayString}
                onClick={() => {
                  if (selectedDateString < todayString) return;

                  setNewTaskDate(selectedDateString);
                  setShowAddTask(true);
                }}
              >
                <Plus size={16} />
                {selectedDateString < todayString
                  ? "Past dates are view-only"
                  : "Add task to this day"}
              </button>
            </section>

          </aside>
        </div>
      </div>
    );
  }



  function AnalyticsPage() {

      // TIME TRACKING ANALYTICS

    const totalTrackedSeconds = tasks.reduce(
      (total, task) =>
        total + (task.totalTimeSpentSeconds || 0),
      0
    );

    const todayTrackedSeconds = tasks.reduce(
      (total, task) => {
        const todaySessions = (task.timeSessions || []).filter(
          (session) =>
            session.startedAt &&
            formatDate(new Date(session.startedAt)) === todayString
        );

        const sessionSeconds = todaySessions.reduce(
          (sum, session) => sum + (session.durationSeconds || 0),
          0
        );

        const activeSeconds =
          task.timerStatus === "running" && task.lastTimerStartedAt &&
          formatDate(new Date(task.lastTimerStartedAt)) === todayString
            ? Math.max(
                0,
                Math.floor(
                  (Date.now() - new Date(task.lastTimerStartedAt).getTime()) / 1000
                )
              )
            : 0;

        return total + sessionSeconds + activeSeconds;
      },
      0
    );

    const averageTrackedSeconds = tasks.length
      ? Math.floor(totalTrackedSeconds / tasks.length)
      : 0;
    const now = Date.now();

    // Calculate the duration of an individual timer session
    function getSessionSeconds(session) {
      if (!session.startedAt) return 0;

      const start = new Date(session.startedAt).getTime();

      if (Number.isNaN(start)) return 0;

      if (session.endedAt) {
        return Math.max(
          0,
          Number(
            session.durationSeconds ||
            Math.floor(
              (new Date(session.endedAt).getTime() - start) / 1000
            )
          )
        );
      }

      // Include currently running sessions
      return Math.max(0, Math.floor((now - start) / 1000));
    }

    function formatTrackedTime(seconds) {
      const safe = Math.max(0, Math.floor(seconds || 0));
      const hours = Math.floor(safe / 3600);
      const minutes = Math.floor((safe % 3600) / 60);

      if (hours > 0) return `${hours}h ${minutes}m`;
      return `${minutes}m`;
    }

    // Prepare the last seven days
    const lastSevenDays = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));

      const dateString = formatDate(date);

      const dayTasks = tasks.filter(
        (task) => task.dueDate === dateString
      );

      const done = dayTasks.filter((task) => task.completed).length;

      let trackedSeconds = 0;

      tasks.forEach((task) => {
        (task.timeSessions || []).forEach((session) => {
          if (
            session.startedAt &&
            formatDate(new Date(session.startedAt)) === dateString
          ) {
            trackedSeconds += getSessionSeconds(session);
          }
        });
      });

      return {
        dateString,
        label: date.toLocaleDateString("en-US", {
          weekday: "short",
        }),
        total: dayTasks.length,
        completed: done,
        percentage: dayTasks.length
          ? Math.round((done / dayTasks.length) * 100)
          : 0,
        trackedSeconds,
      };
    });

    

    const weeklyTrackedSeconds = lastSevenDays.reduce(
      (total, day) => total + day.trackedSeconds,
      0
    );

    const maximumTrackedSeconds = Math.max(
      ...lastSevenDays.map((day) => day.trackedSeconds),
      1
    );

    // Calculate time spent on each task
    const taskTimeBreakdown = tasks
      .map((task) => {
        const activeSeconds =
          task.timerStatus === "running" && task.lastTimerStartedAt
            ? Math.max(
                0,
                Math.floor(
                  (now - new Date(task.lastTimerStartedAt).getTime()) / 1000
                )
              )
            : 0;

        return {
          id: task.id,
          title: task.title,
          completed: task.completed,
          seconds: (task.totalTimeSpentSeconds || 0) + activeSeconds,
        };
      })
      .filter((task) => task.seconds > 0)
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 5);

    const highPriority = tasks.filter(
      (task) => task.priority === "High"
    ).length;

    const mediumPriority = tasks.filter(
      (task) => task.priority === "Medium"
    ).length;

    const lowPriority = tasks.filter(
      (task) => task.priority === "Low"
    ).length;

    return (
      <>
        <div className="df-page-intro">
          <div>
            <div className="df-eyebrow">MEASURE YOUR PROGRESS</div>
            <h1>Your analytics</h1>
            <p>A clearer picture of the effort you're putting in.</p>
          </div>
        </div>

        {/* OVERVIEW STATISTICS */}
        
  <section className="df-stats-grid df-analytics-stats">
    <div className="df-stat-card">
      <div className="df-stat-top">
        <span>Total tasks</span>
        <ListTodo size={18} />
      </div>
      <strong>{tasks.length}</strong>
      <p>All tasks created</p>
    </div>

    <div className="df-stat-card">
      <div className="df-stat-top">
        <span>Completion rate</span>
        <TrendingUp size={18} />
      </div>
      <strong>{overallProgress}%</strong>
      <p>Across all your tasks</p>
    </div>

    <div className="df-stat-card">
      <div className="df-stat-top">
        <span>Upcoming</span>
        <CalendarDays size={18} />
      </div>
      <strong>{upcomingTasks.length}</strong>
      <p>Tasks planned ahead</p>
    </div>

    <div className="df-stat-card">
      <div className="df-stat-top">
        <span>Overdue</span>
        <Clock3 size={18} />
      </div>
      <strong>{overdueTasks.length}</strong>
      <p>Tasks past their due date</p>
    </div>

    <div className="df-stat-card">
      <div className="df-stat-top">
        <span>Total focus time</span>
        <Clock3 size={18} />
      </div>
      <strong>{formatTrackedTime(totalTrackedSeconds)}</strong>
      <p>Time tracked across all tasks</p>
    </div>

    <div className="df-stat-card">
      <div className="df-stat-top">
        <span>Today's focus time</span>
        <Sun size={18} />
      </div>
      <strong>{formatTrackedTime(todayTrackedSeconds)}</strong>
      <p>Time tracked today</p>
    </div>
  </section>


        {/* TIME TRACKING INSIGHTS */}
        <section className="df-time-analytics-grid">

          {/* WEEKLY TIME CHART */}
          <div className="df-card df-time-chart-card">
            <div className="df-card-heading">
              <div>
                <span className="df-eyebrow">SMART TIME COACH</span>
                <h2>Your tracked time</h2>
                <p>How you've spent your time over the last seven days.</p>
              </div>
            </div>

            <div className="df-week-chart df-time-week-chart">
              {lastSevenDays.map((day) => (
                <div className="df-chart-column" key={day.dateString}>
                  <div className="df-chart-bar-area">
                    <div
                      className="df-chart-bar df-time-chart-bar"
                      style={{
                        height: `${
                          day.trackedSeconds > 0
                            ? Math.max(
                                (day.trackedSeconds / maximumTrackedSeconds) * 100,
                                5
                              )
                            : 0
                        }%`,
                      }}
                      title={`${formatTrackedTime(day.trackedSeconds)} tracked`}
                    />
                  </div>

                  <span>{day.label}</span>
                  <small>{formatTrackedTime(day.trackedSeconds)}</small>
                </div>
              ))}
            </div>

            <div className="df-weekly-time-total">
              <div>
                <span>Total tracked this week</span>
                <strong>{formatTrackedTime(weeklyTrackedSeconds)}</strong>
              </div>
              <Clock3 size={21} />
            </div>
          </div>

          {/* TIME BY TASK */}
          <div className="df-card df-task-time-card">
            <div className="df-card-heading">
              <div>
                <span className="df-eyebrow">TASK BREAKDOWN</span>
                <h2>Time by task</h2>
                <p>Tasks with the most recorded time.</p>
              </div>
            </div>

            {taskTimeBreakdown.length === 0 ? (
              <div className="df-time-empty">
                <Clock3 size={25} />
                <strong>No tracked time yet</strong>
                <p>Start a task timer to see your time insights here.</p>
              </div>
            ) : (
              <div className="df-task-time-list">
                {taskTimeBreakdown.map((task) => (
                  <div className="df-task-time-item" key={task.id}>
                    <div className="df-task-time-heading">
                      <div>
                        <strong>{task.title}</strong>
                        <span>
                          {task.completed ? "Completed" : "In progress"}
                        </span>
                      </div>

                      <strong className="df-task-time-value">
                        {formatTrackedTime(task.seconds)}
                      </strong>
                    </div>

                    <div className="df-task-time-track">
                      <span
                        style={{
                          width: `${
                            (task.seconds /
                              taskTimeBreakdown[0].seconds) *
                            100
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* EXISTING TASK ANALYTICS */}
        <section className="df-analytics-grid">
          <div className="df-card df-chart-card">
            <div className="df-card-heading">
              <div>
                <span className="df-eyebrow">YOUR ACTIVITY</span>
                <h2>Last seven days</h2>
                <p>Daily task completion</p>
              </div>
            </div>

            <div className="df-week-chart">
              {lastSevenDays.map((day) => (
                <div className="df-chart-column" key={day.dateString}>
                  <div className="df-chart-bar-area">
                    <div
                      className="df-chart-bar"
                      style={{
                        height: `${Math.max(day.percentage, 4)}%`,
                      }}
                      title={`${day.completed} of ${day.total} completed`}
                    />
                  </div>
                  <span>{day.label}</span>
                  <small>{day.percentage}%</small>
                </div>
              ))}
            </div>
          </div>

          <div className="df-card df-priority-card">
            <div className="df-card-heading">
              <div>
                <span className="df-eyebrow">TASK BREAKDOWN</span>
                <h2>By priority</h2>
                <p>How your tasks are distributed</p>
              </div>
            </div>

            {[
              { label: "High priority", value: highPriority, color: "high" },
              { label: "Medium priority", value: mediumPriority, color: "medium" },
              { label: "Low priority", value: lowPriority, color: "low" },
            ].map((item) => (
              <div className="df-priority-breakdown" key={item.label}>
                <div>
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                </div>

                <div className="df-progress-track">
                  <span
                    className={item.color}
                    style={{
                      width: `${
                        tasks.length
                          ? (item.value / tasks.length) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="df-bottom-insight">
          <div className="df-insight-icon">
            <Sparkles size={20} />
          </div>
          <div>
            <strong>Keep showing up.</strong>
            <p>
              Your progress is built from the small actions you take
              consistently.
            </p>
          </div>
        </section>
      </>
    );
  }



    // ----------------------------------------
    // PAGE: SETTINGS
    // ----------------------------------------

    
  function SettingsPage() {
    function ReminderToggle({ label, description, setting }) {
      return (
        <div className="df-notification-row">
          <div className="df-notification-info">
            <strong>{label}</strong>
            <span>{description}</span>
          </div>

          <button
            type="button"
            className={`df-setting-toggle ${
              reminderSettings[setting] ? "active" : ""
            }`}
            onClick={() =>
              updateReminderSetting(
                setting,
                !reminderSettings[setting]
              )
            }
            aria-label={`Toggle ${label}`}
            aria-pressed={reminderSettings[setting]}
          >
            <span />
          </button>
        </div>
      );
    }

    return (
      <>
        <div className="df-page-intro">
          <div>
            <div className="df-eyebrow">YOUR WORKSPACE</div>
            <h1>Settings</h1>
            <p>Manage your account and workspace preferences.</p>
          </div>
        </div>

        {/* ACCOUNT DETAILS */}
        <section className="df-card df-settings-card">
          <span className="df-eyebrow">ACCOUNT DETAILS</span>

          <div className="df-settings-profile">
            <div className="df-settings-avatar">
              {getInitials(currentUser.name)}
            </div>
            <div>
              <h2>{currentUser.name}</h2>
              <p>{currentUser.email}</p>
            </div>
          </div>

          <div className="df-settings-divider" />

          <div className="df-settings-row">
            <div>
              <strong>Workspace</strong>
              <span>Your personal Dayflow workspace</span>
            </div>
            <span className="df-settings-value">Personal</span>
          </div>

          <div className="df-settings-row">
            <div>
              <strong>Account</strong>
              <span>Signed in to your Dayflow account</span>
            </div>
            <span className="df-settings-value">Active</span>
          </div>

          <div className="df-settings-divider" />

          <button
            className="df-signout-button"
            onClick={handleLogout}
          >
            <LogOut size={17} />
            Sign out of Dayflow
          </button>
        </section>

        {/* NOTIFICATION PREFERENCES */}
        <section className="df-card df-notification-card">
          <div className="df-notification-heading">
            <div>
              <span className="df-eyebrow">STAY ON TRACK</span>
              <h2>Notifications & Reminders</h2>
              <p>Choose how Dayflow keeps you informed throughout your day.</p>
            </div>
            <div className="df-notification-heading-icon">
              <Bell size={22} />
            </div>
          </div>

          {preferenceSyncMessage && (
            <p className="df-settings-sync-message" role="status">
              {preferenceSyncMessage}
            </p>
          )}

          <div className="df-settings-divider" />

          <span className="df-notification-group-label">
            TASK REMINDERS
          </span>

          <ReminderToggle
            label="Task completion reminders"
            description="Get notified when it's time to review your current task."
            setting="taskReminders"
          />

          <ReminderToggle
            label="Routine reminders"
            description="Get notified when it's time for a scheduled daily habit."
            setting="routineReminders"
          />

          <ReminderToggle
            label="Estimated-time alerts"
            description="Receive an alert when a task reaches its estimated duration."
            setting="estimatedTimeAlerts"
          />

          <ReminderToggle
            label="Next-task notifications"
            description="See what's scheduled after your current task."
            setting="nextTaskAlerts"
          />

          <div className="df-settings-divider" />

          <span className="df-notification-group-label">
            REMINDER PREFERENCES
          </span>

          <ReminderToggle
            label="Notification sound"
            description="Play a short in-app sound when a task or routine reminder appears."
            setting="reminderSound"
          />

          <div className="df-notification-row">
            <div className="df-notification-info">
              <strong>Snooze duration</strong>
              <span>Choose how long to wait before reminding you again.</span>
            </div>

            <select
              className="df-snooze-select"
              value={reminderSettings.snoozeDuration}
              onChange={(event) =>
                updateReminderSetting(
                  "snoozeDuration",
                  event.target.value
                )
              }
            >
              <option value="5">5 minutes</option>
              <option value="10">10 minutes</option>
              <option value="15">15 minutes</option>
              <option value="30">30 minutes</option>
            </select>
          </div>


          {/* BROWSER PUSH NOTIFICATIONS */}
          <div className="df-settings-divider" />

          <span className="df-notification-group-label">
            BROWSER NOTIFICATIONS
          </span>

          <div className="df-notification-row">
            <div className="df-notification-info">
              <strong>Browser notifications</strong>
              <span>
                Receive reminders even when Dayflow is not open in a tab.
              </span>
              <span>
                Status: {pushPermission}
              </span>
            </div>

            <button
  type="button"
  className="df-primary-button"
  onClick={enablePushNotifications}
  disabled={pushLoading}
>
  {pushLoading
    ? "Enabling..."
    : pushPermission === "granted"
      ? "Finish notification setup"
      : "Enable notifications"}
</button>
          </div>

          {pushMessage && (
            <p role="status">{pushMessage}</p>
          )}


          <div className="df-notification-note">
            <Bell size={16} />
            <span>
              Your preferences are saved automatically. You remain in
              control of when tasks are completed or moved.
            </span>
          </div>
        </section>
      </>
    );
  }


    // ----------------------------------------
    // CURRENT PAGE
    // ----------------------------------------

    const pageComponents = {
  Overview: OverviewPage,
  "My Tasks": TasksPage,
  "Daily Routine": RoutinePage,
  Calendar: CalendarPage,
  Analytics: AnalyticsPage,
  "Smart Time Coach": SmartTimeCoachPage,
  "Student Assistant": StudentAssistant,
  "Dayflow Pulse": PulsePage,
  Settings: SettingsPage,
};
const ActivePage = pageComponents[activeNav] || OverviewPage;

    // ----------------------------------------
    // MAIN APPLICATION
    // ----------------------------------------

    return (
      <div className="df-app">
      {activeTimeReminder && (
  <div className="df-reminder-overlay">
    <div className="df-reminder-modal">
      <div className="df-reminder-icon">
        <Clock3 size={26} />
      </div>

      <span className="df-eyebrow">TIME CHECK</span>

      <h2>Your estimated time is up.</h2>

      <p>
        Have you completed{" "}
        <strong>{activeTimeReminder.title}</strong>?
      </p>

      <div className="df-reminder-actions">
        <button
          type="button"
          className="df-reminder-primary"
          onClick={async () => {
            await handleTimerAction(activeTimeReminder, "stop");
            await toggleTask(activeTimeReminder.id);
            setActiveTimeReminder(null);
          }}
        >
          <Check size={16} />
          Mark completed
        </button>

        <button
          type="button"
          onClick={() => setActiveTimeReminder(null)}
        >
          Continue working
        </button>

        <button
  type="button"
  onClick={() => {
    const settings = JSON.parse(
      localStorage.getItem("dayflow_reminder_settings") || "{}"
    );

    const minutes = Number(settings.snoozeDuration || 10);

    setSnoozedUntil((previous) => ({
      ...previous,
      [activeTimeReminder.id]: Date.now() + minutes * 60 * 1000,
    }));

    setRemindedTaskIds((previous) =>
      previous.filter((id) => id !== activeTimeReminder.id)
    );

    setActiveTimeReminder(null);
  }}
>
  Remind me again
</button>
      </div>
    </div>
  </div>
)}


{/* DAILY ROUTINE REMINDER */}
{activeRoutineReminder && (
  <div className="df-reminder-overlay">
    <div className="df-reminder-modal">
      <div className="df-reminder-icon">
        <Sun size={26} />
      </div>

      <span className="df-eyebrow">DAILY ROUTINE</span>

      <h2>It's time for your habit.</h2>

      <p>
        Your scheduled routine is{" "}
        <strong>{activeRoutineReminder.title}</strong>.
      </p>

      <div className="df-reminder-actions">
        <button
          type="button"
          className="df-reminder-primary"
          onClick={async () => {
            const routineId = activeRoutineReminder.id;
            const reminderDate = activeRoutineReminder.reminderDate;

            try {
              const response = await fetch(
                `${API}/routines/${routineId}`,
                {
                  method: "PUT",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token()}`,
                  },
                  body: JSON.stringify({
                    date: reminderDate,
                    completed: true,
                  }),
                }
              );

              const data = await response.json();

              if (!response.ok) {
                throw new Error(
                  data.message || "Unable to complete routine."
                );
              }

              setRoutines((previous) =>
                previous.map((item) =>
                  item.id === routineId
                    ? {
                        ...data.routine,
                        id: data.routine._id,
                        completedDates:
                          data.routine.completedDates || [],
                      }
                    : item
                )
              );

              setActiveRoutineReminder(null);
            } catch (error) {
              console.error("Complete routine:", error);
              alert(error.message);
            }
          }}
        >
          <Check size={16} />
          Mark completed
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveRoutineReminder(null);
          }}
        >
          Dismiss
        </button>

        <button
          type="button"
          onClick={() => {
            const settings = JSON.parse(
              localStorage.getItem("dayflow_reminder_settings") || "{}"
            );

            const minutes = Number(settings.snoozeDuration || 10);

            setRoutineSnoozedUntil((previous) => ({
              ...previous,
              [activeRoutineReminder.reminderKey]:
                Date.now() + minutes * 60 * 1000,
            }));

            setRoutineRemindedKeys((previous) =>
              previous.filter(
                (key) => key !== activeRoutineReminder.reminderKey
              )
            );

            setActiveRoutineReminder(null);
          }}
        >
          Remind me again
        </button>
      </div>
    </div>
  </div>
)}

        {sidebarOpen && (
          <button
            className="df-mobile-overlay"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          />
        )}

        <aside className={`df-sidebar ${sidebarOpen ? "open" : ""}`}>
          <div className="df-brand">
            <div className="df-brand-icon">
              <Leaf size={21} />
            </div>

            <span>
              dayflow<span className="df-brand-dot">.</span>
            </span>

            <button
              className="df-sidebar-close"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
            >
              <X size={19} />
            </button>
          </div>

          <div className="df-sidebar-label">MENU</div>

          <nav className="df-navigation">
            {navigation.map(({ label, icon: Icon }) => (
              <button
                key={label}
                className={`df-nav-item ${
                  activeNav === label ? "active" : ""
                }`}
                onClick={() => selectNavigation(label)}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{label}</span>

                {label === "My Tasks" && tasks.length > 0 && (
                  <small>{tasks.length}</small>
                )}
              </button>
            ))}
          </nav>

          <div className="df-sidebar-bottom">
            <div className="df-sidebar-note">
              <div className="df-sidebar-note-icon">
                <Sparkles size={17} />
              </div>
              <strong>Make today matter.</strong>
              <p>Small steps. Meaningful progress.</p>
            </div>

            <button
              className={`df-nav-item df-settings-nav ${
                activeNav === "Settings" ? "active" : ""
              }`}
              onClick={() => selectNavigation("Settings")}
            >
              <Settings size={18} />
              <span>Settings</span>
            </button>

            <div className="df-user-profile">
              <div className="df-user-avatar">
                {getInitials(currentUser.name)}
              </div>

              <div className="df-user-info">
                <strong>{currentUser.name}</strong>
                <span>Personal account</span>
              </div>

              <button
                className="df-profile-logout"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </aside>

        <main className="df-main">
          <header className="df-topbar">
            <div className="df-topbar-left">
              <button
                className="df-mobile-menu"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation"
              >
                <Menu size={21} />
              </button>

              <div className="df-breadcrumb">
                Workspace <span>/</span> <strong>{activeNav}</strong>
              </div>
            </div>

            <div className="df-topbar-right">
              <div className="df-search">
                <Search size={17} />
                <input
                  placeholder="Search anything..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="df-topbar-divider" />

              <div className="df-topbar-user">
                <div className="df-topbar-avatar">
                  {getInitials(currentUser.name)}
                </div>
                <span>{currentUser.name.split(" ")[0]}</span>
              </div>
            </div>
          </header>

          <div className="df-page-content">
  <ActivePage API={API} />
</div>
        </main>

        {/* --------------------------------
            ADD TASK MODAL
        -------------------------------- */}

        {showAddTask && (
          <div
            className="df-modal-overlay"
            onClick={() => setShowAddTask(false)}
          >
            <form
              className="df-modal"
              onSubmit={addTask}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="df-modal-header">
                <div>
                  <span className="df-eyebrow">MAKE IT HAPPEN</span>
                  <h2>Create a task</h2>
                  <p>Give your next priority a place.</p>
                </div>

                <button
                  type="button"
                  className="df-modal-close"
                  onClick={() => setShowAddTask(false)}
                  aria-label="Close"
                >
                  <X size={19} />
                </button>
              </div>

              <label htmlFor="new-task-title">Task name</label>
              <input
                id="new-task-title"
                autoFocus
                placeholder="What needs to get done?"
                value={newTask}
                onChange={(event) => setNewTask(event.target.value)}
                required
              />

              <label htmlFor="new-task-date">Due date</label>
              <input
                id="new-task-date"
                type="date"
                min={todayString}
                value={newTaskDate}
                onChange={(event) => setNewTaskDate(event.target.value)}
                required
              />

              <label htmlFor="new-task-priority">Priority</label>
              <select
                id="new-task-priority"
                value={newTaskPriority}
                onChange={(event) => setNewTaskPriority(event.target.value)}
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>


              <label htmlFor="estimatedDuration">
                Estimated time (optional)
              </label>
              <div className="df-estimated-duration-input">
                <input
                  id="estimatedDuration"
                  type="number"
                  min="1"
                  max="1440"
                  placeholder="e.g. 45"
                  value={newTaskEstimatedDuration}
                  onChange={(event) =>
                    setNewTaskEstimatedDuration(event.target.value)
                  }
                />
                <span>minutes</span>
              </div>
              <p className="df-estimated-duration-hint">
                Dayflow will remind you when this time is reached.
              </p>

                
              <div className="df-modal-actions">
                <button
                  type="button"
                  className="df-secondary-button"
                  onClick={() => setShowAddTask(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="df-primary-button"
                  disabled={
                    !newTask.trim() ||
                    !newTaskDate ||
                    newTaskDate < todayString
                  }
                >
                  <Plus size={16} /> Create task
                </button>
              </div>
            </form>
          </div>
        )}

        {/* --------------------------------
            ADD ROUTINE MODAL
        -------------------------------- */}

        {showAddRoutine && (
          <div
            className="df-modal-overlay"
            onClick={() => setShowAddRoutine(false)}
          >
            <form
              className="df-modal"
              onSubmit={addRoutine}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="df-modal-header">
                <div>
                  <span className="df-eyebrow">BUILD CONSISTENCY</span>
                  <h2>Create a routine</h2>
                  <p>Make a good habit part of your day.</p>
                </div>

                <button
                  type="button"
                  className="df-modal-close"
                  onClick={() => setShowAddRoutine(false)}
                  aria-label="Close"
                >
                  <X size={19} />
                </button>
              </div>

              <label htmlFor="new-routine-title">Routine name</label>
              <input
                id="new-routine-title"
                autoFocus
                placeholder="e.g. Morning workout"
                value={newRoutine}
                onChange={(event) => setNewRoutine(event.target.value)}
                required
              />

              <label htmlFor="new-routine-time">Preferred time</label>
              <input
                id="new-routine-time"
                type="time"
                value={newRoutineTime}
                onChange={(event) => setNewRoutineTime(event.target.value)}
              />

              <div className="df-modal-actions">
                <button
                  type="button"
                  className="df-secondary-button"
                  onClick={() => setShowAddRoutine(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="df-primary-button"
                  disabled={!newRoutine.trim()}
                >
                  <Plus size={16} /> Create routine
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  export default App;
