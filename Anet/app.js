// ==========================================
// 1. VÝCHOZÍ STAV + LOCALSTORAGE
// ==========================================
const STORAGE_KEY = "anetHydrationAppState";

const defaultState = {
  weightKg: 54,
  pregnancyWeek: 22,
  wakeTime: "08:00",
  sleepTime: "23:00",
  steps: 0,
  tags: [], // "nausea"
  completedIds: [],
  completedWater: []
};

const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
let userState = { ...defaultState, ...saved };

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(userState));
}

// ==========================================
// 2. DATABÁZE DENNÍHO PLÁNU
// ==========================================
const itemsDB = [
  {
    id: "prenatal_morning",
    name: "BrainMax Prenatal Complex (ráno)",
    dose: "1 kapsle",
    anchor: "wake",
    offsetMin: 90,
    always: true,
    addIf: [],
    conflicts: [],
    note: "Brát se snídaní a Omega-3."
  },
  {
    id: "omega3",
    name: "Omega-3",
    dose: "1 dávka",
    anchor: "wake",
    offsetMin: 90,
    always: true,
    addIf: [],
    conflicts: [],
    note: "Společně s ranním Prenatalem a jídlem – zlepší vstřebání vitamínů rozpustných v tucích."
  },
  {
    id: "prenatal_afternoon",
    name: "BrainMax Prenatal Complex (odpoledne)",
    dose: "1 kapsle",
    anchor: "wake",
    offsetMin: 300,
    always: true,
    addIf: [],
    conflicts: [],
    note: "Brát s obědem nebo odpoledním jídlem."
  },
  {
    id: "walk",
    name: "Procházka (chůze)",
    dose: "30–45 min",
    anchor: "wake",
    offsetMin: 360,
    always: true,
    addIf: [],
    conflicts: [],
    note: "Každodenní klidná chůze na čerstvém vzduchu – podpora cirkulace, trávení a spánku."
  },
  {
    id: "prenatal_evening",
    name: "BrainMax Prenatal Complex (večer)",
    dose: "1 kapsle",
    anchor: "sleep",
    offsetMin: -180,
    always: true,
    addIf: [],
    conflicts: [],
    note: "Brát s večeří (s odstupem od večerního hořčíku)."
  },
  {
    id: "anopyrin",
    name: "Anopyrin",
    dose: "1 tableta",
    anchor: "sleep",
    offsetMin: -120,
    always: true,
    addIf: [],
    conflicts: [],
    note: "Večer po jídle, zapít plnou sklenicí vody (nebrat na lačný žaludek)."
  },
  {
    id: "mg_bisglycinate",
    name: "Magnesium Bisglycinát",
    dose: "1 dávka",
    anchor: "sleep",
    offsetMin: -60,
    always: true,
    addIf: [],
    conflicts: [
      {
        targetId: "prenatal_evening",
        minGapMin: 120,
        reason: "Hořčík a železo z Prenatalu si konkurují při vstřebávání – drž odstup aspoň 2 h."
      }
    ],
    note: "Večer před spaním na uvolnění svalů, křeče a kvalitnější spánek."
  }
];

// ==========================================
// 3. VÝPOČETNÍ ENGINE
// ==========================================
function timeToMin(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

function minToTime(totalMin) {
  const normalized = ((totalMin % 1440) + 1440) % 1440;
  const h = String(Math.floor(normalized / 60)).padStart(2, "0");
  const m = String(normalized % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function getPregnancyProfile(week) {
  const w = Math.min(42, Math.max(1, Number(week) || 22));
  if (w <= 13) {
    return { week: w, trimester: 1, extraWaterMl: 200, stepsGoal: 5500, walkDose: "20–35 min" };
  }
  if (w <= 27) {
    return { week: w, trimester: 2, extraWaterMl: 300, stepsGoal: 6500, walkDose: "30–45 min" };
  }
  if (w <= 35) {
    return { week: w, trimester: 3, extraWaterMl: 400, stepsGoal: 5000, walkDose: "25–35 min" };
  }
  return { week: w, trimester: 3, extraWaterMl: 400, stepsGoal: 4000, walkDose: "15–25 min" };
}

function calculateHydration(state, profile, wakeMin, awakeDuration) {
  const rawMl = state.weightKg * 35 + profile.extraWaterMl;
  const glassSize = 300;
  const glassCount = Math.max(4, Math.ceil(rawMl / glassSize));
  const totalMl = glassCount * glassSize;

  const drinkingWindow = Math.max(120, awakeDuration - 90);
  const stepMin = Math.floor(drinkingWindow / (glassCount - 1));

  const slots = [];
  for (let i = 0; i < glassCount; i++) {
    const mFromWake = i * stepMin;
    slots.push({
      id: `water_${i}`,
      minutesFromWake: mFromWake,
      time: minToTime(wakeMin + mFromWake),
      ml: glassSize
    });
  }

  return { totalMl, slots };
}

function generateDailyPlan(state) {
  const wakeMin = timeToMin(state.wakeTime);
  const sleepMin = timeToMin(state.sleepTime);
  const awakeDuration = (sleepMin - wakeMin + 1440) % 1440 || 900;
  const profile = getPregnancyProfile(state.pregnancyWeek);

  const schedule = itemsDB
    .filter(item => item.always || item.addIf.some(t => state.tags.includes(t)))
    .map(item => {
      const minutesFromWake = item.anchor === "wake"
        ? item.offsetMin
        : awakeDuration + item.offsetMin;

      return {
        ...item,
        dose: item.id === "walk" ? profile.walkDose : item.dose,
        minutesFromWake,
        clockTime: minToTime(wakeMin + minutesFromWake),
        warnings: []
      };
    })
    .sort((a, b) => a.minutesFromWake - b.minutesFromWake);

  // Úprava poznámek při nevolnosti
  if (state.tags.includes("nausea")) {
    schedule.forEach(item => {
      if (item.id.startsWith("prenatal") || item.id === "omega3") {
        item.warnings.push("Nevolnost: nebrat nalačno, počkej na menší jídlo nebo rozděl později.");
      }
      if (item.id === "walk") {
        item.warnings.push("Nevolnost: netlač na pilu – stačí krátké vyvětrání nebo odpočinek.");
      }
    });
  }

  // Upozornění v závěru 3. trimestru (36+ týden)
  if (profile.week >= 36) {
    schedule.forEach(item => {
      if (item.id === "anopyrin") {
        item.warnings.push("36.+ týden: ověř u gynekologa, zda už Anopyrin vysadit.");
      }
      if (item.id === "mg_bisglycinate") {
        item.warnings.push("36.+ týden: ověř u gynekologa, zda už hořčík vysadit před porodem.");
      }
    });
  }

  // Detektor kolizí
  for (let i = 0; i < schedule.length; i++) {
    const a = schedule[i];
    for (let j = i + 1; j < schedule.length; j++) {
      const b = schedule[j];
      const gap = Math.abs(a.minutesFromWake - b.minutesFromWake);
      const conflict = a.conflicts.find(c => c.targetId === b.id) || b.conflicts.find(c => c.targetId === a.id);

      if (conflict && gap < conflict.minGapMin) {
        a.warnings.push(conflict.reason);
      }
    }
  }

  return {
    profile,
    wakeMin,
    awakeDuration,
    awakeHours: (awakeDuration / 60).toFixed(1),
    hydration: calculateHydration(state, profile, wakeMin, awakeDuration),
    schedule
  };
}

// ==========================================
// 4. VYKRESLENÍ UI A OVLÁDÁNÍ
// ==========================================
const weightInput = document.getElementById("weightInput");
const weekInput = document.getElementById("weekInput");
const wakeInput = document.getElementById("wakeInput");
const sleepInput = document.getElementById("sleepInput");
const stepsInput = document.getElementById("stepsInput");

function syncControls() {
  weightInput.value = userState.weightKg;
  weekInput.value = userState.pregnancyWeek;
  wakeInput.value = userState.wakeTime;
  sleepInput.value = userState.sleepTime;
  stepsInput.value = userState.steps;

  document.querySelectorAll("#tagsGroup .pill").forEach(btn => {
    btn.classList.toggle("active", userState.tags.includes(btn.dataset.tag));
  });
}

function render() {
  saveState();
  syncControls();

  const plan = generateDailyPlan(userState);
  const days = ["Neděle", "Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota"];
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nowFromWake = (nowMin - plan.wakeMin + 1440) % 1440;
  const isAwakeWindow = nowFromWake <= plan.awakeDuration;

  document.getElementById("todayInfo").textContent =
    `${days[now.getDay()]} • ${plan.profile.week}. týden (${plan.profile.trimester}. trimestr) • Bdění: ${plan.awakeHours} h`;

  // Hydratace a skluz
  const activeWaterDone = plan.hydration.slots.filter(s => userState.completedWater.includes(s.id));
  const drunkCount = activeWaterDone.length;
  const totalCount = plan.hydration.slots.length;
  const drunkMl = drunkCount * 300;

  document.getElementById("hydrationProgress").textContent =
    `${drunkMl} / ${plan.hydration.totalMl} ml (${drunkCount}/${totalCount})`;

  const expectedByNow = isAwakeWindow
    ? plan.hydration.slots.filter(s => s.minutesFromWake <= nowFromWake).length
    : 0;
  const deficit = expectedByNow - drunkCount;

  const paceBox = document.getElementById("paceBox");
  const nauseaTip = userState.tags.includes("nausea")
    ? " (Pij po malých doušcích, ne najednou.)"
    : "";

  if (drunkCount >= totalCount) {
    paceBox.className = "pace-box ok";
    paceBox.textContent = "Denní cíl vody splněn (100 %).";
  } else if (!isAwakeWindow) {
    paceBox.className = "pace-box";
    paceBox.textContent = `Mimo aktivní pitné okno. Další plán startuje v ${userState.wakeTime}.`;
  } else if (deficit > 0) {
    paceBox.className = "pace-box behind";
    paceBox.textContent = `Ve skluzu o ${deficit} skleničk${deficit === 1 ? "u" : (deficit < 5 ? "y" : "")} (${deficit * 300} ml) – napij se teď.${nauseaTip}`;
  } else {
    paceBox.className = "pace-box ok";
    paceBox.textContent = `Pitný režim držíš v normě (${drunkMl} ml vypito).${nauseaTip}`;
  }

  const nextWater = plan.hydration.slots.find(s => !userState.completedWater.includes(s.id));

  document.getElementById("hydrationSlots").innerHTML = plan.hydration.slots.map(s => {
    const isDone = userState.completedWater.includes(s.id);
    const isOverdue = !isDone && isAwakeWindow && s.minutesFromWake < nowFromWake - 15;
    const isNext = nextWater && s.id === nextWater.id;
    const classes = [
      "water-card",
      isDone ? "done" : "",
      isOverdue ? "is-overdue" : "",
      isNext ? "is-next" : ""
    ].join(" ");

    return `
      <div class="${classes}" data-id="${s.id}">
        <div class="water-time">${s.time}</div>
        <div class="water-amount">${s.ml} ml</div>
      </div>
    `;
  }).join("");

  // Kroky
  const steps = Number(userState.steps) || 0;
  const goal = plan.profile.stepsGoal;
  const pct = Math.min(100, Math.round((steps / goal) * 100));

  document.getElementById("stepsProgress").textContent =
    `${steps.toLocaleString("cs-CZ")} / ${goal.toLocaleString("cs-CZ")} (${pct} %)`;

  const stepsBar = document.getElementById("stepsBar");
  stepsBar.style.width = `${pct}%`;
  stepsBar.classList.toggle("done", steps >= goal);

  // Suplementy a denní plán
  const activeDone = plan.schedule.filter(i => userState.completedIds.includes(i.id)).length;
  document.getElementById("suppProgress").textContent = `${activeDone} / ${plan.schedule.length} splněno`;

  const nextItem = plan.schedule.find(i => !userState.completedIds.includes(i.id));

  document.getElementById("timeline").innerHTML = plan.schedule.map(item => {
    const isDone = userState.completedIds.includes(item.id);
    const isNext = nextItem && item.id === nextItem.id;
    const hasWarn = item.warnings.length > 0;
    const classes = [
      "supp-card",
      hasWarn ? "has-warning" : "",
      isDone ? "done" : "",
      isNext ? "is-next" : ""
    ].join(" ");

    const warningsHtml = item.warnings.map(w => `<div class="warning-box">${w}</div>`).join("");

    return `
      <div class="${classes}" data-id="${item.id}">
        <div class="supp-time">${item.clockTime}</div>
        <div class="supp-body">
          <div class="supp-top">
            <span class="supp-name">${item.name}</span>
            <span class="supp-dose">${item.dose}</span>
          </div>
          <div class="supp-note">${item.note}</div>
          ${warningsHtml}
        </div>
      </div>
    `;
  }).join("");
}

// Události
document.getElementById("wakeNowBtn").addEventListener("click", () => {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  userState.wakeTime = minToTime(nowMin);
  userState.sleepTime = minToTime(nowMin + 15 * 60);
  userState.steps = 0;
  userState.completedIds = [];
  userState.completedWater = [];
  render();
});

document.getElementById("resetDayBtn").addEventListener("click", () => {
  userState.steps = 0;
  userState.completedIds = [];
  userState.completedWater = [];
  render();
});

weightInput.addEventListener("input", e => {
  userState.weightKg = Number(e.target.value) || 54;
  render();
});
weekInput.addEventListener("input", e => {
  userState.pregnancyWeek = Math.min(42, Math.max(1, Number(e.target.value) || 22));
  render();
});
wakeInput.addEventListener("change", e => {
  userState.wakeTime = e.target.value;
  render();
});
sleepInput.addEventListener("change", e => {
  userState.sleepTime = e.target.value;
  render();
});
stepsInput.addEventListener("input", e => {
  userState.steps = Math.max(0, Number(e.target.value) || 0);
  render();
});

document.querySelectorAll("[data-add-steps]").forEach(btn => {
  btn.addEventListener("click", () => {
    userState.steps = (Number(userState.steps) || 0) + Number(btn.dataset.addSteps);
    render();
  });
});

document.querySelectorAll("#tagsGroup .pill").forEach(btn => {
  btn.addEventListener("click", () => {
    const tag = btn.dataset.tag;
    if (userState.tags.includes(tag)) {
      userState.tags = userState.tags.filter(t => t !== tag);
    } else {
      userState.tags.push(tag);
    }
    render();
  });
});

document.getElementById("hydrationSlots").addEventListener("click", e => {
  const card = e.target.closest(".water-card");
  if (!card) return;
  const id = card.dataset.id;

  if (userState.completedWater.includes(id)) {
    userState.completedWater = userState.completedWater.filter(item => item !== id);
  } else {
    userState.completedWater.push(id);
  }
  render();
});

document.getElementById("timeline").addEventListener("click", e => {
  const card = e.target.closest(".supp-card");
  if (!card) return;
  const id = card.dataset.id;

  if (userState.completedIds.includes(id)) {
    userState.completedIds = userState.completedIds.filter(item => item !== id);
  } else {
    userState.completedIds.push(id);
  }
  render();
});

render();
setInterval(render, 60000);