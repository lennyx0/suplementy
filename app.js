// ==========================================
// 1. VÝCHOZÍ STAV + NAČTENÍ Z LOCALSTORAGE
// ==========================================
const defaultState = {
  weightKg: 76,
  wakeTime: "05:30",
  sleepTime: "22:30",
  workout: "none", // "none" | "kb_strength" | "kb_amrap" | "kb_emom"
  workoutTime: "17:00",
  tags: ["want_coffee"], // "shift_night", "high_fatigue", "hangover", "want_coffee"
  completedIds: [],
  completedWater: []
};

const saved = JSON.parse(localStorage.getItem("suppAppState")) || {};
let userState = { ...defaultState, ...saved };

function saveState() {
  localStorage.setItem("suppAppState", JSON.stringify(userState));
}

// ==========================================
// 2. DATABÁZE SUPLEMENTŮ
// ==========================================
const supplementsDB = [
  {
    id: "electrolytes",
    name: "Vilgain Elektrolyty",
    dose: "1 dávka do 500 ml vody",
    anchor: "wake",
    offsetMin: 15,
    frequency: "conditional",
    addIf: ["kb_conditioning", "hangover", "shift_night", "high_fatigue"],
    conflicts: [],
    note: "Ideálně hned po probuzení nebo kolem kondičního tréninku."
  },
  {
    id: "mg_threonate",
    name: "Magnesium L-Threonát",
    dose: "144 mg (elementární)",
    anchor: "wake",
    offsetMin: 30,
    frequency: "daily",
    addIf: [],
    conflicts: [
      {
        targetId: "zinc",
        minGapMin: 120,
        severity: "warning",
        reason: "Zinek a hořčík si ve vyšších dávkách konkurují při vstřebávání."
      }
    ],
    note: "Ranní hořčík na fokus a nervovou soustavu."
  },
  {
    id: "creatine",
    name: "Kreatin monohydrát",
    dose: "5 g",
    anchor: "wake",
    offsetMin: 30,
    frequency: "daily",
    addIf: [],
    conflicts: [],
    note: "Časování není kritické, důležitá je každodenní pravidelnost a dost vody."
  },
  {
    id: "lions_mane",
    name: "Lion's Mane",
    dose: "1 dávka",
    anchor: "wake",
    offsetMin: 30,
    frequency: "cycle_5_2",
    addIf: [],
    conflicts: [],
    note: "Podpora soustředění (Po–Pá, víkend pauza)."
  },
  {
    id: "chaga",
    name: "Chaga",
    dose: "1 dávka",
    anchor: "wake",
    offsetMin: 30,
    frequency: "cycle_5_2",
    addIf: [],
    conflicts: [],
    note: "Antioxidant (Po–Pá, víkend pauza kvůli oxalátům)."
  },
  {
    id: "b_complex",
    name: "B-komplex",
    dose: "1 kapsle",
    anchor: "wake",
    offsetMin: 60,
    frequency: "every_other_day",
    addIf: ["shift_night", "hangover", "high_fatigue"],
    conflicts: [],
    note: "Obden, případně navíc v náročné dny. Nebrat těsně před spaním."
  },
  {
    id: "coffee",
    name: "Káva (kofein)",
    dose: "1 šálek",
    anchor: "wake",
    offsetMin: 90,
    frequency: "conditional",
    addIf: ["want_coffee"],
    conflicts: [
      {
        targetId: "zinc",
        minGapMin: 60,
        severity: "warning",
        reason: "Polyfenoly v kávě snižují vstřebávání zinku."
      },
      {
        targetId: "b_complex",
        minGapMin: 30,
        severity: "warning",
        reason: "Káva může mírně zhoršit vstřebávání některých B vitamínů."
      }
    ],
    note: "Tvrdý stop 8 hodin před plánovaným spánkem."
  },
  {
    id: "d3_k2",
    name: "Vitamín D3 + K2",
    dose: "1 dávka",
    anchor: "wake",
    offsetMin: 240,
    frequency: "daily",
    addIf: [],
    conflicts: [],
    note: "Rozpustné v tucích – brát s hlavním jídlem (ideálně s Omega-3)."
  },
  {
    id: "omega3",
    name: "Omega-3",
    dose: "1 dávka",
    anchor: "wake",
    offsetMin: 240,
    frequency: "daily",
    addIf: [],
    conflicts: [],
    note: "Brát s jídlem, zlepší i vstřebání D3+K2."
  },
  {
    id: "whey",
    name: "Syrovátkový protein (Whey)",
    dose: "30 g",
    anchor: "workout",
    offsetMin: 30,
    frequency: "conditional",
    addIf: ["kb_strength", "kb_conditioning"],
    conflicts: [],
    note: "30 min po tréninku pro doplnění bílkovin."
  },
  {
    id: "zinc",
    name: "Zinek",
    dose: "15–25 mg",
    anchor: "wake",
    offsetMin: 420,
    frequency: "every_other_day",
    addIf: [],
    conflicts: [
      {
        targetId: "mg_bisglycinate",
        minGapMin: 120,
        severity: "warning",
        reason: "Zinek a hořčík si konkurují při vstřebávání."
      }
    ],
    note: "Obden s jídlem, s odstupem od kávy a hořčíku."
  },
  {
    id: "reishi",
    name: "Reishi",
    dose: "1 dávka",
    anchor: "sleep",
    offsetMin: -90,
    frequency: "cycle_5_2",
    addIf: [],
    conflicts: [],
    note: "Zklidnění a regenerace před spánkem (Po–Pá)."
  },
  {
    id: "mg_bisglycinate",
    name: "Magnesium Bisglycinát",
    dose: "1 dávka",
    anchor: "sleep",
    offsetMin: -60,
    frequency: "daily",
    addIf: [],
    conflicts: [],
    note: "Večerní forma hořčíku na spánek a uvolnění svalů."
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

function getEffectiveTags(state) {
  const tags = [...state.tags];
  if (state.workout === "kb_strength") tags.push("kb_strength");
  if (state.workout === "kb_amrap" || state.workout === "kb_emom") {
    tags.push("kb_conditioning");
  }
  return tags;
}

function shouldTakeToday(supp, effectiveTags, date = new Date()) {
  if (supp.addIf.some(tag => effectiveTags.includes(tag))) return true;
  if (supp.frequency === "daily") return true;
  if (supp.frequency === "conditional") return false;

  if (supp.frequency === "cycle_5_2") {
    const day = date.getDay();
    return day !== 0 && day !== 6;
  }

  if (supp.frequency === "every_other_day") {
    const dayNumber = Math.floor(date.getTime() / (1000 * 60 * 60 * 24));
    return dayNumber % 2 === 0;
  }

  return false;
}

function calculateHydration(state, effectiveTags, wakeMin, awakeDuration) {
  let rawMl = state.weightKg * 35;
  if (effectiveTags.includes("kb_strength")) rawMl += 400;
  if (effectiveTags.includes("kb_conditioning")) rawMl += 800;
  if (effectiveTags.includes("hangover")) rawMl += 600;
  if (effectiveTags.includes("shift_night")) rawMl += 300;

  const glassSize = 300;
  const glassCount = Math.max(2, Math.ceil(rawMl / glassSize));
  const totalMl = glassCount * glassSize;

  const slots = [
    { id: "water_0", minutesFromWake: 0, time: minToTime(wakeMin), ml: glassSize },
    { id: "water_1", minutesFromWake: 30, time: minToTime(wakeMin + 30), ml: glassSize }
  ];

  const restCount = glassCount - 2;
  if (restCount > 0) {
    const drinkingWindow = Math.max(120, awakeDuration - 90);
    const remainingWindow = drinkingWindow - 60;
    const stepMin = Math.floor(remainingWindow / restCount);

    for (let i = 0; i < restCount; i++) {
      const mFromWake = 60 + (i + 1) * stepMin;
      slots.push({
        id: `water_${i + 2}`,
        minutesFromWake: mFromWake,
        time: minToTime(wakeMin + mFromWake),
        ml: glassSize
      });
    }
  }

  return { totalMl, slots };
}

function generateDailyPlan(state) {
  const effectiveTags = getEffectiveTags(state);
  const wakeMin = timeToMin(state.wakeTime);
  const sleepMin = timeToMin(state.sleepTime);
  const awakeDuration = (sleepMin - wakeMin + 1440) % 1440 || 960;
  const workoutFromWake = (timeToMin(state.workoutTime || "17:00") - wakeMin + 1440) % 1440;

  const activeSupps = supplementsDB
    .filter(supp => shouldTakeToday(supp, effectiveTags))
    .map(supp => {
      let minutesFromWake;
      if (supp.anchor === "wake") {
        minutesFromWake = supp.offsetMin;
      } else if (supp.anchor === "sleep") {
        minutesFromWake = awakeDuration + supp.offsetMin;
      } else if (supp.anchor === "workout") {
        minutesFromWake = workoutFromWake + supp.offsetMin;
      }

      return {
        ...supp,
        minutesFromWake,
        clockTime: minToTime(wakeMin + minutesFromWake),
        warnings: []
      };
    })
    .sort((a, b) => a.minutesFromWake - b.minutesFromWake);

  // Detektor kolizí
  for (let i = 0; i < activeSupps.length; i++) {
    const a = activeSupps[i];

    if (a.id === "coffee" && (awakeDuration - a.minutesFromWake) < 480) {
      a.warnings.push({
        severity: "danger",
        reason: "Káva je méně než 8 hodin před plánovaným spánkem."
      });
    }

    for (let j = i + 1; j < activeSupps.length; j++) {
      const b = activeSupps[j];
      const gap = Math.abs(a.minutesFromWake - b.minutesFromWake);

      const conflictAB = a.conflicts.find(c => c.targetId === b.id);
      const conflictBA = b.conflicts.find(c => c.targetId === a.id);
      const conflict = conflictAB || conflictBA;

      if (conflict && gap < conflict.minGapMin) {
        const msg = `Kolize s ${b.name} (odstup jen ${gap} min, min. ${conflict.minGapMin} min): ${conflict.reason}`;
        a.warnings.push({ severity: conflict.severity, reason: msg });
      }
    }
  }

  let guardrail = null;
  if (effectiveTags.includes("hangover") && (effectiveTags.includes("kb_conditioning") || effectiveTags.includes("kb_strength"))) {
    guardrail = "⚠️ Kombinace po alkoholu + trénink: Priorita je rehydratace a spánek. Zvaž lehkou mobilitu místo plného KB tréninku.";
  } else if (effectiveTags.includes("high_fatigue") && effectiveTags.includes("kb_conditioning")) {
    guardrail = "⚠️ Velká únava + kondiční trénink (AMRAP/EMOM): Zbytečně přetěžuješ CNS. Raději uber intenzitu nebo dej volno.";
  }

  return {
    wakeMin,
    hydration: calculateHydration(state, effectiveTags, wakeMin, awakeDuration),
    awakeHours: (awakeDuration / 60).toFixed(1),
    schedule: activeSupps,
    guardrail
  };
}

// ==========================================
// 4. VYKRESLENÍ UI A OVLÁDÁNÍ
// ==========================================
const weightInput = document.getElementById("weightInput");
const wakeInput = document.getElementById("wakeInput");
const sleepInput = document.getElementById("sleepInput");
const workoutTimeWrap = document.getElementById("workoutTimeWrap");
const workoutTimeInput = document.getElementById("workoutTimeInput");

function syncControls() {
  weightInput.value = userState.weightKg;
  wakeInput.value = userState.wakeTime;
  sleepInput.value = userState.sleepTime;
  workoutTimeInput.value = userState.workoutTime;

  workoutTimeWrap.classList.toggle("hidden", userState.workout === "none");

  document.querySelectorAll("#workoutGroup .pill").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.workout === userState.workout);
  });

  document.querySelectorAll("#tagsGroup .pill").forEach(btn => {
    btn.classList.toggle("active", userState.tags.includes(btn.dataset.tag));
  });
}

function findNextId(items, completedList, nowFromWake) {
  const uncompleted = items.filter(i => !completedList.includes(i.id));
  if (uncompleted.length === 0) return null;
  const upcoming = uncompleted.find(i => i.minutesFromWake >= nowFromWake - 30);
  return (upcoming || uncompleted[0]).id;
}

function render() {
  saveState();
  syncControls();

  const plan = generateDailyPlan(userState);
  const days = ["Neděle", "Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota"];
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nowFromWake = (nowMin - plan.wakeMin + 1440) % 1440;

  document.getElementById("todayInfo").textContent =
    `${days[now.getDay()]} • Délka bdění: ${plan.awakeHours} h`;

  // Guardrail
  const guardrailBox = document.getElementById("guardrailBox");
  if (plan.guardrail) {
    guardrailBox.textContent = plan.guardrail;
    guardrailBox.classList.remove("hidden");
  } else {
    guardrailBox.classList.add("hidden");
  }

  // Hydratace + průběh + Další na řadě
  const activeWaterDone = plan.hydration.slots.filter(s => userState.completedWater.includes(s.id));
  const drunkMl = activeWaterDone.length * 300;
  document.getElementById("hydrationProgress").textContent =
    `${drunkMl} / ${plan.hydration.totalMl} ml (${activeWaterDone.length}/${plan.hydration.slots.length})`;

  const nextWaterId = findNextId(plan.hydration.slots, userState.completedWater, nowFromWake);

  document.getElementById("hydrationSlots").innerHTML = plan.hydration.slots.map(s => {
    const isDone = userState.completedWater.includes(s.id);
    const doneClass = isDone ? "done" : "";
    const nextClass = s.id === nextWaterId ? "is-next" : "";
    return `
      <div class="water-card ${doneClass} ${nextClass}" data-id="${s.id}">
        <div class="water-time">${s.time}</div>
        <div class="water-amount">${s.ml} ml</div>
      </div>
    `;
  }).join("");

  // Suplementy + průběh + Další na řadě
  const activeSuppsDone = plan.schedule.filter(i => userState.completedIds.includes(i.id)).length;
  document.getElementById("suppProgress").textContent =
    `${activeSuppsDone} / ${plan.schedule.length} splněno`;

  const nextSuppId = findNextId(plan.schedule, userState.completedIds, nowFromWake);

  document.getElementById("timeline").innerHTML = plan.schedule.map(item => {
    const hasDanger = item.warnings.some(w => w.severity === "danger");
    const hasWarn = item.warnings.length > 0;
    const cardClass = hasDanger ? "has-danger" : (hasWarn ? "has-warning" : "");
    const doneClass = userState.completedIds.includes(item.id) ? "done" : "";
    const nextClass = item.id === nextSuppId ? "is-next" : "";

    const warningsHtml = item.warnings.map(w => `
      <div class="warning-box ${w.severity}">${w.reason}</div>
    `).join("");

    return `
      <div class="supp-card ${cardClass} ${doneClass} ${nextClass}" data-id="${item.id}">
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
document.getElementById("resetDayBtn").addEventListener("click", () => {
  userState.completedIds = [];
  userState.completedWater = [];
  render();
});

document.querySelectorAll("#presetGroup .pill").forEach(btn => {
  btn.addEventListener("click", () => {
    const p = btn.dataset.preset;
    if (p === "morning") {
      userState.wakeTime = "05:30";
      userState.sleepTime = "22:30";
      userState.tags = userState.tags.filter(t => t !== "shift_night");
    } else if (p === "night") {
      userState.wakeTime = "15:30";
      userState.sleepTime = "08:30";
      if (!userState.tags.includes("shift_night")) userState.tags.push("shift_night");
    } else if (p === "off") {
      userState.wakeTime = "08:00";
      userState.sleepTime = "23:30";
      userState.tags = userState.tags.filter(t => t !== "shift_night");
    }
    render();
  });
});

weightInput.addEventListener("input", e => {
  userState.weightKg = Number(e.target.value) || 70;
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
workoutTimeInput.addEventListener("change", e => {
  userState.workoutTime = e.target.value;
  render();
});

document.querySelectorAll("#workoutGroup .pill").forEach(btn => {
  btn.addEventListener("click", () => {
    userState.workout = btn.dataset.workout;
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

// První spuštění + průběžná aktualizace „Další na řadě“ každou minutu
render();
setInterval(render, 60000);