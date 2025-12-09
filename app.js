// app.js
import {
  initializeApp
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  query,
  where
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

// 1. Firebase config (replace with your own)
const firebaseConfig = {
  apiKey: "AIzaSyA5McDE1DiNvwAwqM_T7qevTIt0knCaVaQ",
  authDomain: "ai-time-tracker-edccd.firebaseapp.com",
  projectId: "ai-time-tracker-edccd",
  storageBucket: "ai-time-tracker-edccd.firebasestorage.app",
  messagingSenderId: "751789964470",
  appId: "1:751789964470:web:101f91c19ea8b015173a17",
  measurementId: "G-T6R9M1BF1R"
};


const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

// DOM elements
const authSection = document.getElementById("auth-section");
const appSection = document.getElementById("app-section");
const emailLoginForm = document.getElementById("email-login-form");
const googleLoginBtn = document.getElementById("google-login-btn");
const logoutBtn = document.getElementById("logout-btn");
const userEmailSpan = document.getElementById("user-email");

const datePicker = document.getElementById("datePicker");
const activityForm = document.getElementById("activity-form");
const activitiesList = document.getElementById("activities-list");
const remainingTimeP = document.getElementById("remaining-time");
const errorMsg = document.getElementById("error-msg");
const analyseBtn = document.getElementById("analyse-btn");
const dashboardContent = document.getElementById("dashboard-content");

let currentUser = null;
let currentDate = null;
let activities = []; // local cache for current date
let chartInstance = null;

// Helper: format date to YYYY-MM-DD
function getTodayString() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

// Auth state listener
onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    userEmailSpan.textContent = user.email || "Logged in";
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");
    datePicker.value = getTodayString();
    currentDate = datePicker.value;
    loadActivities();
  } else {
    currentUser = null;
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
  }
});

// Email login / signup
emailLoginForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value.trim();

  if (!email || !password) {
    alert("Please enter email and password");
    return;
  }

  if (password.length < 6) {
    alert("Password must be at least 6 characters");
    return;
  }

  try {
    // ✅ Try login first
    await signInWithEmailAndPassword(auth, email, password);
    console.log("Login successful");

  } catch (error) {

    // ✅ If login fails → create account
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      console.log("Account created and logged in");

    } catch (signupError) {
      alert("Signup failed: " + signupError.message);
    }

  }
});



// Google login
googleLoginBtn.addEventListener("click", async () => {
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    alert(err.message);
  }
});

// Logout
logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
});

// Change date
datePicker.addEventListener("change", () => {
  currentDate = datePicker.value;
  loadActivities();
});

// Load activities for selected date
async function loadActivities() {
  if (!currentUser || !currentDate) return;

  activitiesList.innerHTML = "";
  dashboardContent.innerHTML = "";
  errorMsg.textContent = "";
  remainingTimeP.textContent = "Loading...";
  analyseBtn.disabled = true;

  const dayColRef = collection(
    db,
    "users",
    currentUser.uid,
    "days",
    currentDate,
    "activities"
  );

  const snapshot = await getDocs(dayColRef);
  activities = [];
  snapshot.forEach((docSnap) => {
    activities.push({ id: docSnap.id, ...docSnap.data() });
  });

  renderActivities();
  updateDashboard();
}

// Render activities list + remaining time
function renderActivities() {
  activitiesList.innerHTML = "";

  let total = 0;
  activities.forEach((act) => (total += act.duration));

  const remaining = 1440 - total;
  remainingTimeP.textContent = `You have ${remaining} minutes left for this day`;

  if (remaining < 0) {
    errorMsg.textContent =
      "Warning: total minutes exceeded 1440! Please adjust activities.";
  } else {
    errorMsg.textContent = "";
  }

  analyseBtn.disabled = total <= 0;

  activities.forEach((act) => {
    const li = document.createElement("li");
    li.className = "activity-item";
    li.innerHTML = `
      <div>
        <strong>${act.title}</strong> - ${act.duration} mins
        ${act.category ? `(${act.category})` : ""}
      </div>
      <div>
        <button class="edit-btn">Edit</button>
        <button class="delete-btn">Delete</button>
      </div>
    `;

    // Edit handler
    li.querySelector(".edit-btn").addEventListener("click", () => {
      const newTitle = prompt("Edit title:", act.title);
      if (!newTitle) return;
      const newDurationStr = prompt(
        "Edit duration (mins):",
        String(act.duration)
      );
      const newDuration = parseInt(newDurationStr, 10);
      if (isNaN(newDuration) || newDuration <= 0) return;

      const newCategory = prompt(
        "Edit category (blank for none):",
        act.category || ""
      );

      // Validation
      const totalWithoutOld = total - act.duration;
      if (totalWithoutOld + newDuration > 1440) {
        alert("Cannot update: total minutes for the day would exceed 1440.");
        return;
      }

      updateActivity(act.id, {
        title: newTitle,
        duration: newDuration,
        category: newCategory || "",
      });
    });

    // Delete handler
    li.querySelector(".delete-btn").addEventListener("click", () => {
      if (confirm("Delete this activity?")) {
        deleteActivity(act.id);
      }
    });

    activitiesList.appendChild(li);
  });
}

// Add activity
activityForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !currentDate) return;

  const title = document.getElementById("activity-title").value.trim();
  const duration = parseInt(
    document.getElementById("activity-duration").value,
    10
  );
  const category = document.getElementById("activity-category").value;

  if (!title || isNaN(duration) || duration <= 0) {
    errorMsg.textContent = "Please enter valid title and duration.";
    return;
  }

  let total = activities.reduce((sum, act) => sum + act.duration, 0);
  if (total + duration > 1440) {
    errorMsg.textContent =
      "Adding this would exceed 1440 minutes. Please adjust duration.";
    return;
  }

  errorMsg.textContent = "";

  const dayColRef = collection(
    db,
    "users",
    currentUser.uid,
    "days",
    currentDate,
    "activities"
  );

  await addDoc(dayColRef, {
    title,
    duration,
    category,
  });

  activityForm.reset();
  loadActivities();
});

// Update activity
async function updateActivity(id, updates) {
  const docRef = doc(
    db,
    "users",
    currentUser.uid,
    "days",
    currentDate,
    "activities",
    id
  );
  await updateDoc(docRef, updates);
  loadActivities();
}

// Delete activity
async function deleteActivity(id) {
  const docRef = doc(
    db,
    "users",
    currentUser.uid,
    "days",
    currentDate,
    "activities",
    id
  );
  await deleteDoc(docRef);
  loadActivities();
}

// Analyse button → Scroll to dashboard
analyseBtn.addEventListener("click", () => {
  document
    .querySelector(".dashboard-panel")
    .scrollIntoView({ behavior: "smooth" });
});

// Dashboard rendering
function updateDashboard() {
  if (activities.length === 0) {
    dashboardContent.innerHTML = `
      <div class="no-data">
        <div class="no-data-icon">🕒</div>
        <h3>No data available for this day</h3>
        <p>Start logging your day to see insights and charts here.</p>
        <button id="start-logging-btn">Start logging now</button>
      </div>
    `;
    document
      .getElementById("start-logging-btn")
      .addEventListener("click", () => {
        document
          .querySelector(".tracker-panel")
          .scrollIntoView({ behavior: "smooth" });
      });
    destroyChart();
    return;
  }

  // Summary
  const total = activities.reduce((sum, act) => sum + act.duration, 0);
  const hours = Math.floor(total / 60);
  const mins = total % 60;

  const perCategory = {};
  activities.forEach((act) => {
    const cat = act.category || "Uncategorized";
    perCategory[cat] = (perCategory[cat] || 0) + act.duration;
  });

  dashboardContent.innerHTML = `
    <div class="summary-cards">
      <div class="card">
        <h4>Total Time</h4>
        <p>${hours}h ${mins}m</p>
      </div>
      <div class="card">
        <h4>Activities</h4>
        <p>${activities.length}</p>
      </div>
      <div class="card">
        <h4>Categories</h4>
        <p>${Object.keys(perCategory).length}</p>
      </div>
    </div>
    <canvas id="categoryChart"></canvas>
  `;

  // Render pie chart
  const labels = Object.keys(perCategory);
  const data = Object.values(perCategory);
  const ctx = document.getElementById("categoryChart");

  destroyChart();
  chartInstance = new Chart(ctx, {
    type: "pie",
    data: {
      labels,
      datasets: [
        {
          data,
        },
      ],
    },
    options: {
      plugins: {
        legend: {
          position: "bottom",
        },
      },
    },
  });
}

function destroyChart() {
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }
}
