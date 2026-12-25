
"use strict";

// ==========================================
// Atheria | چالش‌های کوتاه
// بانک سؤال: جدول questions در آریانِت
// دسته‌بندی‌ها: آریانِت
// ==========================================

const AUTO_NEXT_DELAY = 1500;

let pages = [];
let navItems = [];

// Eitaa WebApp navigation state. The home page is the root of the mini-app.
let atheriaPageHistory = ["home"];
let eitaaWebApp = null;
let eitaaBackButtonHandler = null;
let eitaaIdentityVerificationPromise = null;

let timerInterval = null;
let autoAdvanceTimer = null;
let secondsLeft = 60;
let selectedAnswer = null;
let answered = false;
let quizExpired = false;
let currentQuestion = null;
let lastAnsweredQuestionId = null;
let currentQuizMode = "daily";
let currentTipIndex = 0;

let currentFreeTopicButton = null;
let currentFreePoolKey = null;
let freePoolFinished = false;
let isFreeQuestionLoading = false;
let isSubmittingFreeAnswer = false;
let currentQuestionSessionId = null;
let currentDailySessionId = null;
let currentDailyExpiresAt = null;
let isDailyLoading = false;
let isSubmittingDailyAnswer = false;

const usedQuestionIds = new Set();

// ----------------------------------
// ابزارهای عمومی
// ----------------------------------

function getElement(id) {
  return document.getElementById(id);
}

function showToast(message) {
  const toast = getElement("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  window.setTimeout(() => {
    toast.classList.remove("show");
  }, 2400);
}

function toFaDigits(value) {
  return String(value).replace(
    /\d/g,
    digit => "۰۱۲۳۴۵۶۷۸۹"[digit]
  );
}

function clearAutoAdvance() {
  if (autoAdvanceTimer !== null) {
    window.clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = null;
  }
}

function setMessage(message, text, visible = true) {
  if (!message) return;

  message.textContent = text;
  message.classList.toggle("hidden", !visible);
}

// ----------------------------------
// پروفایل، امتیازها و تداوم فعالیت از پایگاه داده
// ----------------------------------

// ----------------------------------
// پروفایل از مسیر امن Edge Function
// ----------------------------------

let isProfileSummaryLoading = false;

async function invokeAtheriaProfileAction(action, extra = {}) {
  await ensureAtheriaSession();

  const { data, error } = await supabaseClient.functions.invoke(
    "atheria-quiz",
    {
      body: {
        action,
        ...extra
      }
    }
  );

  if (error) {
    const serverMessage =
      data?.error ||
      error?.message ||
      "ارتباط با تابع سرور برقرار نشد.";

    throw new Error(serverMessage);
  }

  if (!data || data.error) {
    throw new Error(
      data?.error || "پاسخ معتبری از تابع سرور دریافت نشد."
    );
  }

  return data;
}

function getProfileInitial(displayName) {
  const normalized = String(displayName || "").trim();
  return Array.from(normalized)[0] || "ا";
}

function formatMemberSince(value) {
  if (!value) return "عضو اتریا";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "عضو اتریا";

  try {
    const formatted = new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "Asia/Tehran"
    }).format(date);

    return `عضو از ${formatted}`;
  } catch {
    return "عضو اتریا";
  }
}

function renderProfileSummary(summary) {
  const displayName = String(
    summary.display_name || "کاربر اتریا"
  ).trim();

  const initial = getProfileInitial(displayName);
  const totalPoints = Math.max(0, Number(summary.total_points ?? 0));
  const weeklyPoints = Math.max(0, Number(summary.weekly_points ?? 0));
  const streakDays = Math.max(0, Number(summary.streak_days ?? 0));

  if (
    !Number.isFinite(totalPoints) ||
    !Number.isFinite(weeklyPoints) ||
    !Number.isFinite(streakDays)
  ) {
    throw new Error("اطلاعات پروفایل دریافتی معتبر نیست.");
  }

  const weeklyElement = getElement("weekly-points");
  const totalElement = getElement("profile-total-points");
  const profileName = getElement("profile-display-name");
  const profileAvatar = getElement("profile-avatar");
  const headerGreeting = getElement("header-greeting");
  const headerAvatar = getElement("header-avatar");
  const memberSince = getElement("profile-member-since");
  const homeStreak = getElement("home-streak-days");
  const profileStreak = getElement("profile-streak-days");

  if (weeklyElement) weeklyElement.textContent = toFaDigits(weeklyPoints);
  if (totalElement) totalElement.textContent = toFaDigits(totalPoints);
  if (profileName) profileName.textContent = displayName;
  if (profileAvatar) profileAvatar.textContent = initial;
  if (headerGreeting) headerGreeting.textContent = `سلام، ${displayName}`;
  if (headerAvatar) headerAvatar.textContent = initial;

  if (memberSince) {
    memberSince.textContent = formatMemberSince(summary.member_since);
  }

  if (homeStreak) homeStreak.textContent = toFaDigits(streakDays);
  if (profileStreak) profileStreak.textContent = toFaDigits(streakDays);

  const nameInput = getElement("profile-name-input");
  const nameModal = getElement("profile-name-modal");

  if (
    nameInput &&
    (!nameModal || nameModal.classList.contains("hidden"))
  ) {
    nameInput.value = displayName;
  }
}

async function loadMyProfileSummary() {
  if (isProfileSummaryLoading) return;

  isProfileSummaryLoading = true;

  try {
    const data = await invokeAtheriaProfileAction("get_profile");
    const summary = data.summary || data;

    if (!summary || !summary.display_name) {
      throw new Error("خلاصه پروفایل از سرور دریافت نشد.");
    }

    renderProfileSummary(summary);
    const attemptCount = Math.max(0, Number(data.metrics?.attempt_count ?? 0));
    const attemptElements = [getElement("home-attempt-count"), getElement("profile-attempt-count")];
    attemptElements.forEach(element => {
      if (element) element.textContent = Number.isFinite(attemptCount) ? toFaDigits(attemptCount) : "—";
    });

  } catch (error) {
    console.error("Profile summary loading error:", error);

    const errorMessage = error?.message || "خطای نامشخص";
    const memberSince = getElement("profile-member-since");

    if (memberSince) {
      memberSince.textContent = `خطا در دریافت اطلاعات: ${errorMessage}`;
    }

    showToast(`پروفایل بارگذاری نشد: ${errorMessage}`);

    [
      "weekly-points",
      "profile-total-points",
      "home-streak-days",
      "profile-streak-days",
      "home-attempt-count",
      "profile-attempt-count"
    ].forEach(id => {
      const element = getElement(id);
      if (element) element.textContent = "—";
    });

  } finally {
    isProfileSummaryLoading = false;
  }
}

async function saveAtheriaDisplayName(rawName) {
  const displayName = String(rawName || "").trim();

  if (displayName.length < 2 || displayName.length > 40) {
    throw new Error("نام نمایشی باید بین ۲ تا ۴۰ نویسه باشد.");
  }

  const data = await invokeAtheriaProfileAction(
    "update_profile",
    { display_name: displayName }
  );

  const summary = data.summary || data;

  if (!summary?.display_name) {
    throw new Error("سرور نام ذخیره‌شده را برنگرداند.");
  }

  renderProfileSummary(summary);
  return String(summary.display_name);
}

// ----------------------------------
// رتبه‌بندی واقعی بر اساس امتیازهای ۷ روز اخیر
// ----------------------------------

let isLeaderboardLoading = false;

function renderLeaderboard(data) {
  const list = getElement("leaderboard-list");
  const status = getElement("leaderboard-status");
  const homeRank = getElement("home-weekly-rank");
  const entries = Array.isArray(data?.entries) ? data.entries : [];

  if (homeRank) {
    homeRank.textContent = data?.my_rank ? toFaDigits(data.my_rank) : "—";
  }
  const weeklyPointsElement = getElement("weekly-points");
  if (weeklyPointsElement && Number.isFinite(Number(data?.my_points))) {
    weeklyPointsElement.textContent = toFaDigits(Math.max(0, Number(data.my_points)));
  }

  if (!list) return;
  list.replaceChildren();

  if (entries.length === 0) {
    if (status) status.textContent = "هنوز در ۷ روز اخیر امتیازی برای رتبه‌بندی ثبت نشده است.";
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "با شرکت در چالش روزانه یا آزمون آزاد، اولین امتیازت را ثبت کن.";
    list.append(empty);
    return;
  }

  entries.forEach(entry => {
    const row = document.createElement("div");
    row.className = `leader-row${entry.is_current_user ? " current" : ""}`;

    const rank = document.createElement("span");
    rank.className = "rank";
    rank.textContent = toFaDigits(entry.rank);

    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.textContent = getProfileInitial(entry.display_name);

    const person = document.createElement("span");
    person.className = "person-name";
    person.append(document.createTextNode(entry.display_name || "کاربر اتریا"));
    const sub = document.createElement("small");
    sub.textContent = entry.is_current_user ? "رتبه شما" : "شرکت‌کننده اتریا";
    person.append(sub);

    const points = document.createElement("strong");
    points.textContent = `${toFaDigits(entry.points)} امتیاز`;

    row.append(rank, avatar, person, points);
    list.append(row);
  });

  if (status) {
    const rankMessage = data?.my_rank
      ? `رتبه شما: ${toFaDigits(data.my_rank)} از ${toFaDigits(data.participant_count || entries.length)} شرکت‌کننده`
      : "برای ورود به رتبه‌بندی، یک امتیاز در ۷ روز اخیر کسب کن.";
    status.textContent = `${rankMessage} · بازه محاسبه: ۷ روز اخیر`;
  }
}

async function loadLeaderboard(options = {}) {
  if (isLeaderboardLoading) return;
  isLeaderboardLoading = true;
  const status = getElement("leaderboard-status");
  const list = getElement("leaderboard-list");
  if (status && !options.silent) status.textContent = "در حال دریافت رتبه‌بندی از سرور...";
  if (list && !options.silent) list.replaceChildren();

  try {
    const data = await invokeAtheriaProfileAction("get_leaderboard");
    renderLeaderboard(data);
  } catch (error) {
    console.error("Leaderboard loading error:", error);
    const homeRank = getElement("home-weekly-rank");
    const weeklyPoints = getElement("weekly-points");
    if (homeRank) homeRank.textContent = "—";
    if (weeklyPoints) weeklyPoints.textContent = "—";
    if (status) status.textContent = "دریافت رتبه‌بندی ناموفق بود. اتصال سرور را بررسی کن.";
    if (list) {
      list.replaceChildren();
      const message = document.createElement("p");
      message.className = "muted";
      message.textContent = error?.message || "خطای دریافت رتبه‌بندی.";
      list.append(message);
    }
    if (!options.silent && getElement("page-leaderboard")?.classList.contains("active")) {
      showToast("رتبه‌بندی از سرور دریافت نشد.");
    }
  } finally {
    isLeaderboardLoading = false;
  }
}

// ----------------------------------
// اتصال به SDK ایتا و دکمه بازگشت داخلی
// ----------------------------------

function getActivePageName() {
  const activePage = document.querySelector(".page.active");
  return activePage?.id?.replace(/^page-/, "") || "home";
}

function syncEitaaBackButton(name = getActivePageName()) {
  const backButton = eitaaWebApp?.BackButton;
  if (!backButton) return;

  try {
    if (name === "home") backButton.hide();
    else backButton.show();
  } catch (error) {
    console.warn("Eitaa BackButton could not be updated:", error);
  }
}

function handleAtheriaBackNavigation() {
  // A back press closes the top-most dialog before changing the page.
  const visibleModal = document.querySelector(".modal:not(.hidden)");
  if (visibleModal) {
    visibleModal.classList.add("hidden");
    return;
  }

  const currentPage = getActivePageName();
  if (currentPage === "home") {
    syncEitaaBackButton("home");
    return;
  }

  if (atheriaPageHistory.length > 1) atheriaPageHistory.pop();
  const previousPage = atheriaPageHistory[atheriaPageHistory.length - 1] || "home";
  showPage(previousPage, { fromHistory: true });
}

function initializeEitaaWebApp() {
  eitaaWebApp = window.Eitaa?.WebApp || null;
  if (!eitaaWebApp) return;

  try {
    eitaaWebApp.ready?.();
    eitaaWebApp.expand?.();
    eitaaWebApp.BackButton?.hide();

    if (eitaaWebApp.BackButton?.onClick && !eitaaBackButtonHandler) {
      eitaaBackButtonHandler = handleAtheriaBackNavigation;
      eitaaWebApp.BackButton.onClick(eitaaBackButtonHandler);
    }
  } catch (error) {
    console.warn("Eitaa WebApp SDK initialization failed:", error);
  }
}

async function verifyEitaaIdentityIfAvailable() {
  if (eitaaIdentityVerificationPromise) return eitaaIdentityVerificationPromise;

  eitaaIdentityVerificationPromise = (async () => {
    const webApp = window.Eitaa?.WebApp;
    if (!webApp) return { inEitaa: false, verified: false };

    const initData = typeof webApp.initData === "string" ? webApp.initData : "";
    if (!initData.trim()) {
      console.warn("Eitaa WebApp is available, but initData is empty.");
      showToast("اطلاعات ورود ایتا دریافت نشد؛ اتریا را از لینک رسمی برنامک باز کن.");
      return { inEitaa: true, verified: false };
    }

    // Only the raw initData string is sent. Do not use initDataUnsafe for authentication.
    const result = await invokeAtheriaProfileAction("verify_eitaa_init_data", {
      init_data: initData
    });
    window.ATHERIA_EITAA_USER = result.user || null;
    return { inEitaa: true, verified: true, user: result.user || null };
  })();

  try {
    return await eitaaIdentityVerificationPromise;
  } finally {
    eitaaIdentityVerificationPromise = null;
  }
}

// ----------------------------------
// مدیریت صفحات
// ----------------------------------

function returnToPreviousAtheriaPage(fallbackPage = "home") {
  const currentPage = getActivePageName();
  const lastHistoryPage = atheriaPageHistory[atheriaPageHistory.length - 1];
  if (currentPage !== fallbackPage && lastHistoryPage === currentPage && atheriaPageHistory.length > 1) {
    atheriaPageHistory.pop();
  }
  const previousPage = atheriaPageHistory[atheriaPageHistory.length - 1] || fallbackPage;
  showPage(previousPage, { fromHistory: true });
}

function showPage(name, options = {}) {
  const currentPage = getActivePageName();
  if (currentPage !== name && !options.fromHistory) {
    if (name === "home") {
      atheriaPageHistory = ["home"];
    } else if (atheriaPageHistory[atheriaPageHistory.length - 1] !== name) {
      atheriaPageHistory.push(name);
    }
  }
  pages.forEach(page => {
    page.classList.toggle(
      "active",
      page.id === `page-${name}`
    );
  });

  navItems.forEach(item => {
    item.classList.toggle(
      "active",
      item.dataset.page === name
    );
  });

  if (name !== "quiz") {
    stopTimer();
    clearAutoAdvance();
  }

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });

  if (name === "quiz" && currentQuizMode === "daily") {
    void loadDailyChallenge();
  }

  if (name === "home" || name === "profile") {
    void loadMyProfileSummary();
  }

  if (name === "home" || name === "profile") {
    void loadLeaderboard({ silent: true });
  } else if (name === "leaderboard") {
    void loadLeaderboard();
  }

  syncEitaaBackButton(name);
}

// ----------------------------------
// تایمر
// ----------------------------------

function stopTimer() {
  if (timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateTimer() {
  const timer = getElement("timer");
  const progress = getElement("timer-progress");

  if (timer) {
    timer.textContent = toFaDigits(
      `۰۰:${String(secondsLeft).padStart(2, "0")}`
    );
  }

  if (progress) {
    progress.style.width = `${
      Math.max(0, secondsLeft) / 60 * 100
    }%`;
  }
}

// ----------------------------------
// چالش روزانه متصل به سرور
// ----------------------------------

function renderQuestionOptions(question) {
  const labels = ["الف", "ب", "ج", "د"];
  const buttons = document.querySelectorAll(".answer-option");

  if (buttons.length !== 4 || !Array.isArray(question?.options) || question.options.length !== 4) {
    throw new Error("اطلاعات سؤال یا گزینه‌ها معتبر نیست.");
  }

  buttons.forEach((button, index) => {
    button.disabled = false;
    button.classList.remove("correct", "wrong", "selected");
    const label = document.createElement("span");
    label.textContent = labels[index];
    button.replaceChildren(label, document.createTextNode(` ${question.options[index]}`));
  });
}

async function invokeDailyAction(action, extra = {}) {
  await ensureAtheriaSession();
  const { data, error } = await supabaseClient.functions.invoke("atheria-quiz", {
    body: { action, ...extra }
  });
  if (error) {
    throw new Error(data?.error || error.message || "ارتباط با سرور برقرار نشد.");
  }
  if (!data || data.error) throw new Error(data?.error || "پاسخ سرور معتبر نیست.");
  return data;
}

function setDailyLoadingState(message) {
  const questionText = getElement("question-text");
  const feedback = getElement("quiz-feedback");
  const submitButton = getElement("submit-exit");
  if (questionText) questionText.textContent = message;
  if (feedback) {
    feedback.className = "feedback hidden";
    feedback.textContent = "";
  }
  document.querySelectorAll(".answer-option").forEach(button => {
    button.disabled = true;
    button.classList.remove("correct", "wrong", "selected");
  });
  if (submitButton) {
    submitButton.textContent = "در حال بارگذاری...";
    submitButton.disabled = true;
  }
}

async function loadDailyChallenge() {
  if (isDailyLoading || currentQuizMode !== "daily" || !getElement("page-quiz")?.classList.contains("active")) return;
  isDailyLoading = true;
  stopTimer();
  clearAutoAdvance();
  answered = false;
  quizExpired = false;
  selectedAnswer = null;
  isSubmittingDailyAnswer = false;
  currentDailySessionId = null;
  currentDailyExpiresAt = null;
  setDailyLoadingState("در حال دریافت چالش امروز...");

  try {
    const data = await invokeDailyAction("get_daily_challenge");
    if (data.already_answered && data.result) {
      currentQuestion = data.question || null;
      if (currentQuestion) {
        const questionText = getElement("question-text");
        if (questionText) questionText.textContent = currentQuestion.question_text;
        renderQuestionOptions(currentQuestion);
        const category = getElement("daily-category");
        if (category) category.textContent = data.question.category_title || "چالش روزانه";
      }
      showDailyResult(data.result);
      return;
    }

    if (!data.question || typeof data.session_id !== "string") {
      throw new Error("سؤال یا نشست چالش روزانه از سرور دریافت نشد.");
    }

    currentQuestion = data.question;
    currentDailySessionId = data.session_id;
    currentDailyExpiresAt = data.expires_at;
    const questionText = getElement("question-text");
    if (questionText) questionText.textContent = currentQuestion.question_text;
    const category = getElement("daily-category");
    if (category) category.textContent = currentQuestion.category_title || "چالش روزانه";
    renderQuestionOptions(currentQuestion);

    const feedback = getElement("quiz-feedback");
    if (feedback) {
      feedback.className = "feedback hidden";
      feedback.textContent = "";
    }
    const submitButton = getElement("submit-exit");
    if (submitButton) {
      submitButton.textContent = "ثبت پاسخ";
      submitButton.disabled = true;
    }

    secondsLeft = Math.max(0, Math.min(60, Number(data.remaining_seconds ?? 60)));
    updateTimer();
    if (secondsLeft <= 0) {
      await finishDailyChallenge(true);
      return;
    }
    timerInterval = window.setInterval(() => {
      secondsLeft = Math.max(0, secondsLeft - 1);
      updateTimer();
      if (secondsLeft <= 0) {
        stopTimer();
        void finishDailyChallenge(true);
      }
    }, 1000);
  } catch (error) {
    console.error("Daily challenge loading error:", error);
    setDailyLoadingState("دریافت چالش روزانه ناموفق بود.");
    const feedback = getElement("quiz-feedback");
    if (feedback) {
      feedback.className = "feedback error";
      feedback.textContent = error?.message || "خطای نامشخص در دریافت چالش.";
    }
    const submitButton = getElement("submit-exit");
    if (submitButton) {
      submitButton.textContent = "بازگشت به خانه";
      submitButton.disabled = false;
    }
  } finally {
    isDailyLoading = false;
  }
}

function showDailyResult(result) {
  if (currentQuestion?.id) lastAnsweredQuestionId = String(currentQuestion.id);
  stopTimer();
  answered = true;
  isSubmittingDailyAnswer = false;
  const correct = result.correct === true;
  const selectedIndex = result.selected_index ?? result.selectedIndex ?? null;
  const correctIndex = Number(result.correct_index);
  const expired = result.expired === true;

  const feedback = getElement("quiz-feedback");
  if (feedback) {
    feedback.className = `feedback ${correct ? "success" : "error"}`;
    feedback.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = correct
      ? "پاسخ صحیح بود؛ یک امتیاز ثبت شد."
      : expired ? "زمان پاسخ‌گویی تمام شد." : "پاسخ اشتباه بود.";
    const explanation = document.createElement("p");
    explanation.textContent = result.explanation || "";
    feedback.append(heading, explanation);
  }

  document.querySelectorAll(".answer-option").forEach((button, index) => {
    button.disabled = true;
    button.classList.toggle("correct", Number.isInteger(correctIndex) && index === correctIndex);
    button.classList.toggle("wrong", selectedIndex !== null && index === Number(selectedIndex) && !correct);
  });

  const submitButton = getElement("submit-exit");
  if (submitButton) {
    submitButton.textContent = "خروج";
    submitButton.disabled = false;
  }
  const timer = getElement("timer");
  if (timer) timer.textContent = "ثبت‌شده";
  const progress = getElement("timer-progress");
  if (progress) progress.style.width = "0%";
  void loadMyProfileSummary();
}

async function finishDailyChallenge(expired = false) {
  if (answered || isSubmittingDailyAnswer || !currentDailySessionId || !currentQuestion) return;
  if (!expired && selectedAnswer === null) return;

  stopTimer();
  isSubmittingDailyAnswer = true;
  const submitButton = getElement("submit-exit");
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "در حال ثبت پاسخ...";
  }
  const feedback = getElement("quiz-feedback");
  if (feedback) {
    feedback.className = "feedback";
    feedback.textContent = "در حال بررسی پاسخ و ثبت نتیجه...";
  }
  document.querySelectorAll(".answer-option").forEach(button => button.disabled = true);

  try {
    const data = await invokeDailyAction("submit_daily_answer", {
      selected_index: expired ? null : selectedAnswer
    });
    if (typeof data.correct !== "boolean" || !Number.isInteger(Number(data.correct_index))) {
      throw new Error("نتیجه معتبر از سرور دریافت نشد.");
    }
    showDailyResult(data);
  } catch (error) {
    console.error("Daily answer submission error:", error);
    isSubmittingDailyAnswer = false;
    if (feedback) {
      feedback.className = "feedback error";
      feedback.textContent = error?.message || "ثبت پاسخ ناموفق بود. اتصال اینترنت را بررسی کن.";
    }
    if (submitButton) {
      submitButton.textContent = "تلاش دوباره";
      submitButton.disabled = false;
    }
    if (expired) quizExpired = true;
    if (!expired) {
      document.querySelectorAll(".answer-option").forEach(button => button.disabled = false);
    }
  }
}

// شناسه محتوایی برای جلوگیری از تکرار سؤال
function getQuestionKey(question) {
  if (question?.external_id) return String(question.external_id);
  if (question?.id) return String(question.id);

  return String(question?.question_text || "")
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, " ")
    .trim();
}

function getFreePoolKey(slug, difficulty) {
  return `${slug || "all-categories"}::${difficulty || "all"}`;
}

function resetFreeQuestionCycle() {
  usedQuestionIds.clear();
  freePoolFinished = false;
}

// ----------------------------------
// آزمون آزاد
// ----------------------------------

async function loadFreeQuestion(topicButton) {
  if (!topicButton || isFreeQuestionLoading) return;

  const message = getElement("topic-message");
  const difficultySelect = getElement("difficulty-select");
  const selectedDifficulty = difficultySelect?.value || "all";

  const isRandom = topicButton.classList.contains("random-test-card");
  const slug = isRandom ? null : topicButton.dataset.slug || null;
  const poolKey = getFreePoolKey(slug, selectedDifficulty);

  if (currentFreePoolKey !== poolKey) {
    currentFreePoolKey = poolKey;
    resetFreeQuestionCycle();
  } else if (freePoolFinished) {
    resetFreeQuestionCycle();
  }

  clearAutoAdvance();
  stopTimer();

  isFreeQuestionLoading = true;
  topicButton.disabled = true;
  setMessage(message, "در حال دریافت سؤال از پایگاه داده...", true);

  try {
    await ensureAtheriaSession();

    const { data, error } = await supabaseClient.functions.invoke(
      "atheria-quiz",
      {
        body: {
          action: "get_question",
          category_slug: slug,
          difficulty: selectedDifficulty,
          exclude_ids: [...usedQuestionIds].slice(0, 1501)
        }
      }
    );

    if (error) throw error;

    if (data?.done) {
      freePoolFinished = true;
      currentQuestion = null;
      currentQuestionSessionId = null;
      stopTimer();
      returnToPreviousAtheriaPage("test");
      setMessage(
        message,
        "سؤال‌های این مجموعه به پایان رسید. برای شروع دوباره، همین دسته را دوباره انتخاب کن.",
        true
      );
      return;
    }

    if (!data?.question || !data?.session_id) {
      throw new Error("پاسخ سرور کامل نیست؛ دوباره تلاش کن.");
    }

    const serverQuestion = data.question;

    if (
      !serverQuestion.id ||
      !serverQuestion.external_id ||
      !serverQuestion.question_text ||
      !Array.isArray(serverQuestion.options) ||
      serverQuestion.options.length !== 4
    ) {
      throw new Error("ساختار سؤال دریافت‌شده از سرور معتبر نیست.");
    }

    currentQuestion = {
      id: String(serverQuestion.id),
      external_id: String(serverQuestion.external_id),
      category: String(serverQuestion.category_slug || slug || ""),
      difficulty: String(serverQuestion.difficulty || "medium"),
      question_text: String(serverQuestion.question_text),
      options: serverQuestion.options.map(option => String(option)),
      explanation: String(
        serverQuestion.explanation || "توضیحی برای این سؤال ثبت نشده است."
      )
    };

    currentQuestionSessionId = String(data.session_id);
    usedQuestionIds.add(getQuestionKey(currentQuestion));
    currentFreeTopicButton = topicButton;
    currentQuizMode = "free";

    selectedAnswer = null;
    answered = false;
    quizExpired = false;
    secondsLeft = 60;

    const questionText = getElement("question-text");
    if (!questionText) {
      throw new Error("بخش نمایش متن سؤال در صفحه آزمون پیدا نشد.");
    }

    questionText.textContent = currentQuestion.question_text;
    renderQuestionOptions(currentQuestion);

    const feedback = getElement("quiz-feedback");
    if (feedback) {
      feedback.className = "feedback hidden";
      feedback.textContent = "";
    }

    const submitButton = getElement("submit-exit");
    if (submitButton) {
      submitButton.textContent = "خروج";
      submitButton.disabled = false;
    }

    updateTimer();
    setMessage(message, "", false);
    showPage("quiz");
    startFreeTimer();

  } catch (error) {
    console.error("Arianet question loading error:", error);
    stopTimer();
    returnToPreviousAtheriaPage("test");
    setMessage(
      message,
      error.message || "دریافت سؤال از پایگاه داده ناموفق بود.",
      true
    );
  } finally {
    topicButton.disabled = false;
    isFreeQuestionLoading = false;
  }
}

// ----------------------------------
// تایمر آزمون آزاد
// ----------------------------------

function startFreeTimer() {
  stopTimer();

  timerInterval = window.setInterval(() => {
    secondsLeft -= 1;
    updateTimer();

    if (secondsLeft <= 0) {
      stopTimer();
      quizExpired = true;
      finishFreeQuiz(true);
    }
  }, 1000);
}

// ----------------------------------
// نتیجه آزمون آزاد
// ----------------------------------

async function finishFreeQuiz(expired = false) {
  if (
    answered ||
    isSubmittingFreeAnswer ||
    !currentQuestion ||
    !currentQuestionSessionId ||
    currentQuizMode !== "free"
  ) {
    return;
  }

  stopTimer();
  clearAutoAdvance();
  isSubmittingFreeAnswer = true;

  const feedback = getElement("quiz-feedback");
  if (feedback) {
    feedback.className = "feedback";
    feedback.textContent = "در حال بررسی پاسخ و ثبت نتیجه...";
  }

  document.querySelectorAll(".answer-option").forEach(button => {
    button.disabled = true;
  });

  try {
    await ensureAtheriaSession();

    const { data, error } = await supabaseClient.functions.invoke(
      "atheria-quiz",
      {
        body: {
          action: "submit_answer",
          session_id: currentQuestionSessionId,
          selected_index: expired ? null : selectedAnswer
        }
      }
    );

    if (error) throw error;

    if (
      !data ||
      typeof data.correct !== "boolean" ||
      !Number.isInteger(Number(data.correct_index))
    ) {
      throw new Error("نتیجه معتبر از سرور دریافت نشد.");
    }

    currentQuestion.correct_index = Number(data.correct_index);
    lastAnsweredQuestionId = String(currentQuestion.id);
    const correct = data.correct === true;
    const wasExpired = data.expired === true || expired === true;
    answered = true;

    // امتیاز آزمون آزاد در سرور ثبت شده است؛ نمایش را از دیتابیس تازه می‌کنیم.
    void loadMyProfileSummary();

    if (feedback) {
      feedback.className = `feedback ${correct ? "success" : "error"}`;
      feedback.replaceChildren();

      const heading = document.createElement("strong");
      heading.textContent = wasExpired
        ? "زمان پاسخ‌گویی تمام شد."
        : correct
          ? "پاسخ صحیح بود؛ یک امتیاز گرفتی."
          : "پاسخ اشتباه بود.";

      const explanation = document.createElement("p");
      explanation.textContent = String(
        data.explanation || currentQuestion.explanation
      );

      feedback.append(heading, explanation);
    }

    document.querySelectorAll(".answer-option").forEach((button, index) => {
      button.disabled = true;
      button.classList.toggle(
        "correct",
        index === currentQuestion.correct_index
      );
      button.classList.toggle(
        "wrong",
        index === selectedAnswer && !correct
      );
    });

    const submitButton = getElement("submit-exit");
    if (submitButton) {
      submitButton.textContent = "خروج";
      submitButton.disabled = false;
    }

    const timer = getElement("timer");
    if (timer) timer.textContent = wasExpired ? "پایان" : "ثبت‌شده";

    const progress = getElement("timer-progress");
    if (progress) progress.style.width = "0%";

    if (
      currentFreeTopicButton &&
      getElement("page-quiz")?.classList.contains("active")
    ) {
      autoAdvanceTimer = window.setTimeout(() => {
        autoAdvanceTimer = null;

        if (
          currentQuizMode === "free" &&
          currentFreeTopicButton &&
          getElement("page-quiz")?.classList.contains("active")
        ) {
          loadFreeQuestion(currentFreeTopicButton);
        }
      }, AUTO_NEXT_DELAY);
    }

  } catch (error) {
    console.error("Answer submission error:", error);

    if (feedback) {
      feedback.className = "feedback error";
      feedback.textContent =
        "پاسخ در سرور ثبت نشد. اتصال را بررسی کن و دوباره گزینه را انتخاب کن.";
    }

    document.querySelectorAll(".answer-option").forEach(button => {
      button.disabled = false;
    });

    const timer = getElement("timer");
    if (timer) timer.textContent = "توقف";

    const progress = getElement("timer-progress");
    if (progress) progress.style.width = "0%";
  } finally {
    isSubmittingFreeAnswer = false;
  }
}

// ----------------------------------
// ورود مهمان برای فراخوانی امن Edge Function
// ----------------------------------

async function ensureAtheriaSession() {
  if (
    typeof supabaseClient === "undefined" ||
    !supabaseClient?.auth
  ) {
    throw new Error("اتصال آریانِت در دسترس نیست.");
  }

  const { data: sessionData, error: sessionError } =
    await supabaseClient.auth.getSession();

  if (sessionError) throw sessionError;

  if (sessionData?.session?.access_token) {
    return sessionData.session;
  }

  const { data, error } =
    await supabaseClient.auth.signInAnonymously();

  if (error) throw error;

  if (!data?.session?.access_token) {
    throw new Error("ورود مهمان انجام نشد؛ تنظیمات Auth را بررسی کن.");
  }

  return data.session;
}

// ----------------------------------
// حساب دائمی: تبدیل مهمان، ورود و انتقال سوابق
// ----------------------------------

let authModalMode = "register";
const PENDING_GUEST_TOKEN_KEY = "atheria_pending_guest_access_token";

async function getCurrentAtheriaUser() {
  const { data, error } = await supabaseClient.auth.getUser();
  if (error) throw error;
  return data?.user || null;
}

function setAuthFeedback(message, isError = false) {
  const feedback = getElement("auth-feedback");
  if (!feedback) return;
  feedback.textContent = message;
  feedback.classList.remove("hidden");
  feedback.classList.toggle("auth-error", isError);
}

function setAuthModalMode(mode) {
  authModalMode = mode;
  const title = getElement("auth-modal-title");
  const description = getElement("auth-modal-description");
  const emailWrap = getElement("auth-email-wrap");
  const phoneWrap = getElement("auth-phone-wrap");
  const passwordWrap = getElement("auth-password-wrap");
  const confirmWrap = getElement("auth-confirm-wrap");
  const submit = getElement("auth-submit");
  const feedback = getElement("auth-feedback");
  const email = getElement("auth-email");
  const phone = getElement("auth-phone");
  const password = getElement("auth-password");
  const confirm = getElement("auth-password-confirm");
  const loginSwitch = getElement("auth-switch-login");
  const registerSwitch = getElement("auth-switch-register");
  const phoneLoginSwitch = getElement("auth-switch-phone-login");
  const forgot = getElement("auth-forgot-password");
  const needsEmail = mode === "register" || mode === "login";
  const needsPhone = mode === "phone-login";
  const needsPassword = mode === "login" || mode === "phone-login" || mode === "password";

  if (feedback) feedback.classList.add("hidden");
  if (email) email.required = needsEmail;
  if (phone) phone.required = needsPhone;
  if (password) password.required = needsPassword;
  if (confirm) confirm.required = mode === "password";
  emailWrap?.classList.toggle("hidden", !needsEmail);
  phoneWrap?.classList.toggle("hidden", !needsPhone);
  passwordWrap?.classList.toggle("hidden", !needsPassword);
  confirmWrap?.classList.toggle("hidden", mode !== "password");
  loginSwitch?.classList.toggle("hidden", !["register", "phone-login"].includes(mode));
  registerSwitch?.classList.toggle("hidden", !["login", "phone-login"].includes(mode));
  phoneLoginSwitch?.classList.toggle("hidden", !["register", "login"].includes(mode));
  forgot?.classList.toggle("hidden", mode !== "login");

  const copy = {
    register: ["حفظ حساب مهمان", "ایمیل خودت را وارد کن. پس از تأیید ایمیل، برای حساب رمز عبور تعیین می‌کنی. شناسه و سوابق فعلی حفظ می‌شوند.", "ارسال ایمیل تأیید"],
    login: ["ورود به حساب اتریا", "با ایمیل و رمز عبوری که قبلاً ثبت کرده‌ای وارد شو. سوابق مهمان همین دستگاه نیز به حساب منتقل می‌شوند.", "ورود با ایمیل"],
    "phone-login": ["ورود با شماره موبایل", "شماره موبایلی را که قبلاً به حساب اتریا متصل و تأیید کرده‌ای، همراه رمز عبور وارد کن. سوابق مهمان همین دستگاه نیز منتقل می‌شوند.", "ورود با موبایل"],
    password: ["تنظیم رمز عبور", "برای حساب تأییدشده‌ات یک رمز عبور انتخاب کن تا بعداً با ایمیل یا شماره موبایل وارد شوی.", "ذخیره رمز عبور"]
  }[mode];
  if (title) title.textContent = copy[0];
  if (description) description.textContent = copy[1];
  if (submit) submit.textContent = copy[2];
  if (password) password.autocomplete = mode === "login" || mode === "phone-login" ? "current-password" : "new-password";
}

function toEnglishDigits(value) {
  return String(value || "")
    .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

function normalizeIranianPhone(value) {
  let phone = toEnglishDigits(value).replace(/[\s\-()]/g, "");
  if (phone.startsWith("0098")) phone = "+" + phone.slice(2);
  else if (phone.startsWith("98")) phone = "+" + phone;
  else if (phone.startsWith("0")) phone = "+98" + phone.slice(1);
  else if (/^9\d{9}$/.test(phone)) phone = "+98" + phone;
  if (!/^\+989\d{9}$/.test(phone)) {
    throw new Error("شماره معتبر وارد کن؛ مانند 09123456789.");
  }
  return phone;
}

let pendingPhoneChangeNumber = null;

function openAtheriaPhoneModal() {
  const phoneInput = getElement("phone-link-input");
  const codeInput = getElement("phone-link-code");
  const codeWrap = getElement("phone-link-code-wrap");
  const sendButton = getElement("phone-link-submit");
  const feedback = getElement("phone-link-feedback");
  if (feedback) {
    feedback.textContent = "";
    feedback.classList.add("hidden");
  }
  if (!pendingPhoneChangeNumber) {
    if (phoneInput) { phoneInput.disabled = false; phoneInput.value = ""; phoneInput.required = true; }
    if (codeInput) { codeInput.value = ""; codeInput.required = false; }
    codeWrap?.classList.add("hidden");
    if (sendButton) sendButton.textContent = "ارسال کد تأیید";
  } else {
    if (phoneInput) { phoneInput.value = pendingPhoneChangeNumber; phoneInput.disabled = true; phoneInput.required = false; }
    if (codeInput) { codeInput.value = ""; codeInput.required = true; }
    codeWrap?.classList.remove("hidden");
    if (sendButton) sendButton.textContent = "تأیید و اتصال شماره";
  }
  getElement("phone-link-modal")?.classList.remove("hidden");
}

function setPhoneLinkFeedback(message, isError = false) {
  const feedback = getElement("phone-link-feedback");
  if (!feedback) return;
  feedback.textContent = message;
  feedback.classList.remove("hidden");
  feedback.classList.toggle("auth-error", isError);
}

async function submitAtheriaPhoneLink(event) {
  event.preventDefault();
  const submit = getElement("phone-link-submit");
  if (submit) { submit.disabled = true; submit.textContent = "در حال بررسی..."; }
  try {
    if (!pendingPhoneChangeNumber) {
      const phone = normalizeIranianPhone(getElement("phone-link-input")?.value || "");
      const user = await getCurrentAtheriaUser();
      if (!user) throw new Error("نشست کاربر پیدا نشد؛ صفحه را تازه‌سازی کن.");
      if (user.phone === phone && user.phone_confirmed_at) {
        setPhoneLinkFeedback("این شماره قبلاً به همین حساب متصل و تأیید شده است.");
        return;
      }
      const { error } = await supabaseClient.auth.updateUser({ phone });
      if (error) throw error;
      pendingPhoneChangeNumber = phone;
      const input = getElement("phone-link-input");
      const codeWrap = getElement("phone-link-code-wrap");
      const codeInput = getElement("phone-link-code");
      if (input) { input.value = phone; input.disabled = true; input.required = false; }
      if (codeInput) codeInput.required = true;
      codeWrap?.classList.remove("hidden");
      if (submit) submit.textContent = "تأیید و اتصال شماره";
      setPhoneLinkFeedback("کد تأیید پیامکی ارسال شد. کد را در همین صفحه وارد کن. شماره پس از تأیید به همین حساب فعلی متصل می‌شود.");
    } else {
      const token = toEnglishDigits(getElement("phone-link-code")?.value || "").replace(/\s/g, "");
      if (!/^\d{6,10}$/.test(token)) throw new Error("کد پیامکی باید بین ۶ تا ۱۰ رقم باشد.");
      const { error } = await supabaseClient.auth.verifyOtp({
        phone: pendingPhoneChangeNumber,
        token,
        type: "phone_change"
      });
      if (error) throw error;
      const linkedPhone = pendingPhoneChangeNumber;
      pendingPhoneChangeNumber = null;
      getElement("phone-link-modal")?.classList.add("hidden");
      showToast("شماره موبایل به حساب فعلی متصل شد.");
      await refreshAtheriaAccountStatus();
      await loadMyProfileSummary();
      setPhoneLinkFeedback(`شماره ${linkedPhone} با موفقیت تأیید شد.`);
    }
  } catch (error) {
    console.error("Phone linking error:", error);
    setPhoneLinkFeedback(error?.message || "اتصال شماره انجام نشد.", true);
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = pendingPhoneChangeNumber ? "تأیید و اتصال شماره" : "ارسال کد تأیید";
    }
  }
}

function openAtheriaAuthModal(mode) {
  setAuthModalMode(mode);
  const email = getElement("auth-email");
  const phone = getElement("auth-phone");
  const password = getElement("auth-password");
  const confirm = getElement("auth-password-confirm");
  if (email && mode === "password") email.value = "";
  if (phone) phone.value = "";
  if (password) password.value = "";
  if (confirm) confirm.value = "";
  getElement("auth-modal")?.classList.remove("hidden");
}

async function refreshAtheriaAccountStatus() {
  const status = getElement("account-status");
  const registerButton = getElement("account-register-btn");
  const loginButton = getElement("account-login-btn");
  const passwordButton = getElement("account-password-btn");
  const phoneButton = getElement("account-phone-btn");
  try {
    let user = await getCurrentAtheriaUser();
    if ((user?.email || user?.phone) && user.is_anonymous === true) {
      const { error: refreshError } = await supabaseClient.auth.refreshSession();
      if (!refreshError) user = await getCurrentAtheriaUser();
    }
    const permanent = !!user && user.is_anonymous === false && !!(user.email || user.phone);
    if (permanent) {
      const identifiers = [user.email, user.phone].filter(Boolean).join(" | ");
      if (status) status.textContent = `حساب دائمی فعال است: ${identifiers}`;
      registerButton?.classList.add("hidden");
      loginButton?.classList.add("hidden");
      passwordButton?.classList.remove("hidden");
      if (phoneButton) {
        phoneButton.textContent = user.phone ? "تغییر شماره موبایل" : "اتصال شماره موبایل";
        phoneButton.classList.remove("hidden");
      }
    } else {
      if (status) status.textContent = "اکنون با حساب مهمان وارد شده‌ای. می‌توانی ایمیل یا شماره موبایل را به همین حساب متصل کنی تا سوابق حفظ شوند.";
      registerButton?.classList.remove("hidden");
      loginButton?.classList.remove("hidden");
      passwordButton?.classList.add("hidden");
      if (phoneButton) {
        phoneButton.textContent = "اتصال شماره موبایل به حساب مهمان";
        phoneButton.classList.remove("hidden");
      }
    }
  } catch (error) {
    console.error("Account status error:", error);
    if (status) status.textContent = "وضعیت حساب در دسترس نیست. اتصال را بررسی کن.";
  }
}

async function mergePendingGuestData() {
  const guestToken = sessionStorage.getItem(PENDING_GUEST_TOKEN_KEY);
  if (!guestToken) return null;

  // Ensure the destination profile exists before moving the guest profile.
  await invokeAtheriaProfileAction("get_profile");
  const result = await invokeAtheriaProfileAction("merge_guest_data", {
    guest_access_token: guestToken
  });
  sessionStorage.removeItem(PENDING_GUEST_TOKEN_KEY);
  return result;
}

async function submitAtheriaAuthForm(event) {
  event.preventDefault();
  const button = getElement("auth-submit");
  const email = String(getElement("auth-email")?.value || "").trim().toLowerCase();
  const rawPhone = String(getElement("auth-phone")?.value || "").trim();
  const password = String(getElement("auth-password")?.value || "");
  const confirmation = String(getElement("auth-password-confirm")?.value || "");

  if (button) {
    button.disabled = true;
    button.textContent = "در حال انجام...";
  }

  try {
    if (authModalMode === "register") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("یک نشانی ایمیل معتبر وارد کن.");
      }
      const user = await getCurrentAtheriaUser();
      if (!user?.is_anonymous) {
        throw new Error("این حساب از قبل دائمی است. برای ورود به حساب دیگر، گزینه ورود را انتخاب کن.");
      }
      const { error } = await supabaseClient.auth.updateUser(
        { email },
        { emailRedirectTo: window.location.href.split("#")[0] }
      );
      if (error) throw error;
      setAuthFeedback("ایمیل تأیید ارسال شد. لینک را باز کن و سپس به همین برنامک برگرد؛ سوابق حساب مهمان حفظ می‌شود.");
      await refreshAtheriaAccountStatus();

    } else if (authModalMode === "phone-login") {
      const phone = normalizeIranianPhone(rawPhone);
      if (password.length < 8) throw new Error("رمز عبور را با حداقل ۸ نویسه وارد کن.");
      const { data: oldSessionData, error: oldSessionError } = await supabaseClient.auth.getSession();
      if (oldSessionError) throw oldSessionError;
      const oldSession = oldSessionData?.session;
      const oldUser = oldSession?.user;
      if (oldUser?.is_anonymous && oldSession?.access_token) {
        sessionStorage.setItem(PENDING_GUEST_TOKEN_KEY, oldSession.access_token);
      }
      const { error } = await supabaseClient.auth.signInWithPassword({ phone, password });
      if (error) {
        sessionStorage.removeItem(PENDING_GUEST_TOKEN_KEY);
        throw error;
      }
      try {
        await mergePendingGuestData();
      } catch (mergeError) {
        console.error("Guest history merge pending:", mergeError);
        setAuthFeedback("ورود موفق بود، اما انتقال سوابق مهمان کامل نشد. اتصال را بررسی کن و صفحه را تازه‌سازی کن تا دوباره تلاش شود.", true);
        await refreshAtheriaAccountStatus();
        await loadMyProfileSummary();
        return;
      }
      getElement("auth-modal")?.classList.add("hidden");
      showToast("ورود با شماره موبایل موفق بود.");
      await loadMyProfileSummary();
      await refreshAtheriaAccountStatus();

    } else if (authModalMode === "password") {
      if (password.length < 8) throw new Error("رمز عبور باید دست‌کم ۸ نویسه داشته باشد.");
      if (password !== confirmation) throw new Error("تکرار رمز عبور با رمز اصلی یکسان نیست.");
      const user = await getCurrentAtheriaUser();
      if (!user || user.is_anonymous) {
        throw new Error("ابتدا ایمیل یا شماره موبایل حساب را تأیید کن و دوباره به برنامک برگرد.");
      }
      const { error } = await supabaseClient.auth.updateUser({ password });
      if (error) throw error;
      setAuthFeedback("رمز عبور ذخیره شد. اکنون با ایمیل یا شماره موبایل و همین رمز می‌توانی وارد شوی.");
      await refreshAtheriaAccountStatus();
      window.setTimeout(() => getElement("auth-modal")?.classList.add("hidden"), 1300);

    } else if (authModalMode === "login") {
      if (!email || !password) throw new Error("ایمیل و رمز عبور را وارد کن.");
      const { data: oldSessionData, error: oldSessionError } = await supabaseClient.auth.getSession();
      if (oldSessionError) throw oldSessionError;
      const oldSession = oldSessionData?.session;
      const oldUser = oldSession?.user;
      if (oldUser?.is_anonymous && oldSession?.access_token) {
        sessionStorage.setItem(PENDING_GUEST_TOKEN_KEY, oldSession.access_token);
      }

      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) {
        sessionStorage.removeItem(PENDING_GUEST_TOKEN_KEY);
        throw error;
      }

      try {
        await mergePendingGuestData();
      } catch (mergeError) {
        console.error("Guest history merge pending:", mergeError);
        setAuthFeedback("ورود موفق بود، اما انتقال سوابق مهمان کامل نشد. اتصال را بررسی کن و صفحه را تازه‌سازی کن تا دوباره تلاش شود.", true);
        await refreshAtheriaAccountStatus();
        await loadMyProfileSummary();
        return;
      }

      getElement("auth-modal")?.classList.add("hidden");
      showToast("ورود موفق بود؛ حساب و سوابق بارگذاری شدند.");
      await loadMyProfileSummary();
      await refreshAtheriaAccountStatus();
    }
  } catch (error) {
    console.error("Atheria authentication error:", error);
    setAuthFeedback(error?.message || "عملیات حساب کاربری انجام نشد.", true);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = authModalMode === "register" ? "ارسال ایمیل تأیید" : authModalMode === "password" ? "ذخیره رمز عبور" : authModalMode === "phone-login" ? "ورود با موبایل" : "ورود با ایمیل";
    }
  }
}

async function sendAtheriaPasswordRecovery() {
  const email = String(getElement("auth-email")?.value || "").trim().toLowerCase();
  if (!email) {
    setAuthFeedback("ابتدا ایمیل حساب را وارد کن.", true);
    return;
  }
  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.href.split("#")[0]
    });
    if (error) throw error;
    setAuthFeedback("اگر این ایمیل حساب فعالی داشته باشد، لینک بازیابی رمز برای آن ارسال می‌شود.");
  } catch (error) {
    setAuthFeedback(error?.message || "ارسال لینک بازیابی انجام نشد.", true);
  }
}

// ----------------------------------
// دسته‌بندی‌ها از آریانِت
// ----------------------------------

const categoryGroups = {
  quran: [
    "quran-science",
    "quran-recitation",
    "quran-tafsir",
    "quran-reflection",
    "quran-stories",
    "hadith-islamic"
  ],

  general: [
    "science-technology",
    "history-geography",
    "literature-language",
    "math-logic",
    "psychology-life-skills",
    "nature-environment",
    "sports",
    "arts-culture",
    "general-knowledge"
  ]
};

const categoryIcons = {
  "quran-science": "۞",
  "quran-recitation": "◉",
  "quran-tafsir": "✦",
  "quran-reflection": "☼",
  "quran-stories": "▤",
  "hadith-islamic": "❖",
  "science-technology": "⚗",
  "history-geography": "⌖",
  "literature-language": "✧",
  "math-logic": "▦",
  "psychology-life-skills": "◎",
  "nature-environment": "❀",
  sports: "⚽",
  "arts-culture": "♬",
  "general-knowledge": "✦"
};

function createCategoryCard(category) {
  const button = document.createElement("button");

  button.type = "button";
  button.className = "topic-card glass";
  button.dataset.topic = category.title_fa;
  button.dataset.slug = category.slug;

  const icon = document.createElement("span");
  icon.textContent =
    categoryIcons[category.slug] || "✦";

  const title = document.createElement("strong");
  title.textContent = category.title_fa;

  button.append(icon, title);

  return button;
}

function renderCategories(categories) {
  const topicGrids =
    document.querySelectorAll(".topic-grid");

  if (topicGrids.length < 2) {
    console.error(
      "دو بخش topic-grid در HTML پیدا نشدند."
    );
    return;
  }

  const quran = categories.filter(category =>
    categoryGroups.quran.includes(category.slug)
  );

  const general = categories.filter(category =>
    categoryGroups.general.includes(category.slug)
  );

  topicGrids[0].replaceChildren(
    ...quran.map(createCategoryCard)
  );

  topicGrids[1].replaceChildren(
    ...general.map(createCategoryCard)
  );
}

async function loadQuestionCategories() {
  const message = getElement("topic-message");

  try {
    if (
      typeof supabaseClient === "undefined" ||
      !supabaseClient
    ) {
      throw new Error(
        "اتصال آریانِت در فایل js/supabase.js در دسترس نیست."
      );
    }

    const { data, error } = await supabaseClient
      .from("question_categories")
      .select("slug, title_fa")
      .eq("is_active", true)
      .order("title_fa");

    if (error) throw error;

    if (!Array.isArray(data) || data.length === 0) {
      throw new Error(
        "دسته‌بندی فعالی در آریانِت پیدا نشد."
      );
    }

    renderCategories(data);

  } catch (error) {
    console.error("Category loading error:", error);

    showToast(
      error.message || "دریافت دسته‌بندی‌ها ناموفق بود."
    );

    setMessage(
      message,
      "دریافت دسته‌بندی‌ها ناموفق بود. اتصال آریانِت را بررسی کن.",
      true
    );
  }
}

// ----------------------------------
// نکته‌های روزانه
// ----------------------------------

const tips = [
  {
    category: "دانستنی علمی",
    title: "چرا آسمان آبی است؟",
    body: "مولکول‌های هوا نور آبی خورشید را بیشتر پراکنده می‌کنند."
  },
  {
    category: "طبیعت",
    title: "چرا برگ‌ها سبز هستند؟",
    body: "رنگ‌دانه کلروفیل بخش زیادی از نور سبز را بازمی‌تاباند."
  },
  {
    category: "فناوری",
    title: "GPS چگونه کار می‌کند؟",
    body: "گیرنده GPS با دریافت سیگنال چند ماهواره، موقعیت خود را محاسبه می‌کند."
  },
  {
    category: "فضا",
    title: "یک روز در زهره چقدر طول می‌کشد؟",
    body: "یک چرخش زهره به دور محور خودش حدود ۲۴۳ روز زمینی طول می‌کشد."
  }
];

function renderTip() {
  const tip = tips[currentTipIndex];

  if (!tip) return;

  const category = getElement("tip-category");
  const title = getElement("tip-title");
  const body = getElement("tip-body");
  const readingTime = getElement("tip-reading-time");

  if (category) category.textContent = tip.category;
  if (title) title.textContent = tip.title;
  if (body) body.textContent = tip.body;

  if (readingTime) {
    readingTime.textContent = "زمان مطالعه: کمتر از یک دقیقه";
  }
}

// ----------------------------------
// رویدادهای صفحه
// ----------------------------------

function bindPageEvents() {
  getElement("account-register-btn")?.addEventListener("click", () => openAtheriaAuthModal("register"));
  getElement("account-login-btn")?.addEventListener("click", () => openAtheriaAuthModal("login"));
  getElement("account-password-btn")?.addEventListener("click", () => openAtheriaAuthModal("password"));
  getElement("account-phone-btn")?.addEventListener("click", openAtheriaPhoneModal);
  getElement("phone-link-form")?.addEventListener("submit", submitAtheriaPhoneLink);
  getElement("auth-form")?.addEventListener("submit", submitAtheriaAuthForm);
  getElement("auth-switch-login")?.addEventListener("click", () => setAuthModalMode("login"));
  getElement("auth-switch-register")?.addEventListener("click", () => setAuthModalMode("register"));
  getElement("auth-switch-phone-login")?.addEventListener("click", () => setAuthModalMode("phone-login"));
  getElement("auth-forgot-password")?.addEventListener("click", sendAtheriaPasswordRecovery);

  if (typeof supabaseClient !== "undefined" && supabaseClient?.auth) {
    supabaseClient.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") {
      window.setTimeout(() => openAtheriaAuthModal("password"), 0);
    }
    if (event === "USER_UPDATED" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
      window.setTimeout(() => refreshAtheriaAccountStatus(), 0);
    }
    if (event === "SIGNED_IN" && window.Eitaa?.WebApp) {
      // Retry linking after the user signs in to an existing permanent Atheria account.
      window.setTimeout(() => {
        void verifyEitaaIdentityIfAvailable().catch(error => {
          console.error("Eitaa identity verification after sign-in failed:", error);
          showToast(error?.message || "پیوند حساب ایتا تأیید نشد.");
        });
      }, 0);
    }
    });
  }

  document.addEventListener("click", event => {
    const target = event.target;

    if (!(target instanceof Element)) return;

    // جابه‌جایی بین صفحه‌ها
    const pageButton = target.closest("[data-page]");

    if (pageButton) {
      event.preventDefault();

      const nextPage = pageButton.dataset.page;

      if (nextPage === "quiz") {
        currentQuizMode = "daily";
      }

      const currentActivePage =
        document.querySelector(".page.active")?.id;

      if (
        nextPage === "test" &&
        currentActivePage !== "page-test"
      ) {
        resetFreeQuestionCycle();
        currentFreePoolKey = null;
      }

      showPage(nextPage);
      return;
    }

    // باز کردن پنجره‌ها
    const modalButton = target.closest("[data-modal]");

    if (modalButton) {
      const modal = getElement(modalButton.dataset.modal);

      if (modalButton.dataset.modal === "profile-name-modal") {
        const input = getElement("profile-name-input");
        const currentName = getElement("profile-display-name")?.textContent || "";
        if (input) input.value = currentName;
      }

      modal?.classList.remove("hidden");
      return;
    }

    // بستن پنجره‌ها
    if (target.matches("[data-close]")) {
      target.closest(".modal")?.classList.add("hidden");
      return;
    }

    if (target.classList.contains("modal")) {
      target.classList.add("hidden");
      return;
    }

    // انتخاب گزینه پاسخ
    const answerButton = target.closest(".answer-option");

    if (answerButton) {
      if (
        answered ||
        quizExpired ||
        !getElement("page-quiz")?.classList.contains("active")
      ) {
        return;
      }

      selectedAnswer = Number(answerButton.dataset.answer);

      if (
        !Number.isInteger(selectedAnswer) ||
        selectedAnswer < 0 ||
        selectedAnswer > 3
      ) {
        showToast("شماره گزینه انتخاب‌شده معتبر نیست.");
        return;
      }

      document.querySelectorAll(".answer-option").forEach(button => {
        button.classList.toggle(
          "selected",
          button === answerButton
        );
      });

      if (currentQuizMode === "free") {
        finishFreeQuiz(false);
      } else {
        const submitButton = getElement("submit-exit");

        if (submitButton) {
          submitButton.disabled = false;
        }
      }

      return;
    }

    // شروع آزمون از دسته‌بندی یا آزمون تصادفی
    const topicButton = target.closest(
      ".topic-card, .random-test-card"
    );

    if (topicButton) {
      event.preventDefault();

      if (
        getElement("page-test")?.classList.contains("active")
      ) {
        loadFreeQuestion(topicButton);
      }

      return;
    }
  });

  // دکمه ثبت پاسخ یا خروج
  getElement("submit-exit")?.addEventListener("click", () => {
    if (currentQuizMode === "daily") {
      if (!answered) {
        if (selectedAnswer === null) {
          if (quizExpired && currentDailySessionId) {
            void finishDailyChallenge(true);
          } else if (!currentDailySessionId) {
            showPage("home");
          }
          return;
        }
        void finishDailyChallenge(false);
      } else {
        showPage("home");
      }

      return;
    }

    clearAutoAdvance();
    stopTimer();
    returnToPreviousAtheriaPage("test");
  });

  // باز کردن مستقیم پنجره ویرایش نام
  getElement("edit-profile-name")?.addEventListener("click", event => {
    event.preventDefault();

    const input = getElement("profile-name-input");
    const currentName =
      getElement("profile-display-name")?.textContent || "";

    if (input) {
      input.value =
        currentName === "کاربر اتریا" ? "" : currentName;
    }

    const feedback = getElement("profile-name-feedback");
    if (feedback) {
      feedback.textContent = "";
      feedback.classList.add("hidden");
    }

    getElement("profile-name-modal")?.classList.remove("hidden");
  });

  // ذخیره نام نمایشی در جدول profiles
  getElement("profile-name-form")?.addEventListener("submit", async event => {
    event.preventDefault();

    const input = getElement("profile-name-input");
    const feedback = getElement("profile-name-feedback");
    const submitButton = event.target.querySelector('button[type="submit"]');
    const name = input?.value || "";

    if (feedback) {
      feedback.textContent = "در حال ذخیره نام...";
      feedback.classList.remove("hidden");
    }

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "در حال ذخیره...";
    }

    try {
      const savedName = await saveAtheriaDisplayName(name);

      if (feedback) {
        feedback.textContent = "نام با موفقیت ذخیره شد.";
      }

      getElement("profile-name-modal")?.classList.add("hidden");
      showToast(`نام «${savedName}» ذخیره شد.`);
      await loadMyProfileSummary();

    } catch (error) {
      console.error("Profile name update error:", error);

      const errorMessage = error?.message || "خطای نامشخص";

      if (feedback) {
        feedback.textContent = `ذخیره نام ناموفق بود: ${errorMessage}`;
        feedback.classList.remove("hidden");
      }

      showToast(`ذخیره نام انجام نشد: ${errorMessage}`);

    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = "ذخیره نام";
      }
    }
  });

  // نکته بعدی
  getElement("next-tip")?.addEventListener("click", () => {
    currentTipIndex =
      (currentTipIndex + 1) % tips.length;

    renderTip();
  });

  // ثبت واقعی پیشنهاد سؤال در پایگاه داده
  getElement("suggest-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const feedback = getElement("suggest-feedback");
    const formData = new FormData(form);
    const options = [0, 1, 2, 3].map(index => String(formData.get(`option_${index}`) || "").trim());

    if (feedback) {
      feedback.textContent = "در حال ارسال پیشنهاد به سرور...";
      feedback.classList.remove("hidden", "auth-error");
    }
    if (button) { button.disabled = true; button.textContent = "در حال ارسال..."; }

    try {
      await invokeAtheriaProfileAction("submit_question_suggestion", {
        question_text: String(formData.get("question_text") || "").trim(),
        options,
        correct_index: Number(formData.get("correct_index")),
        category_slug: String(formData.get("category_slug") || "")
      });
      form.reset();
      getElement("suggest-modal")?.classList.add("hidden");
      showToast("پیشنهاد سؤال با موفقیت برای بررسی ذخیره شد.");
    } catch (error) {
      console.error("Question suggestion error:", error);
      if (feedback) {
        feedback.textContent = error?.message || "ذخیره پیشنهاد انجام نشد.";
        feedback.classList.remove("hidden");
        feedback.classList.add("auth-error");
      }
    } finally {
      if (button) { button.disabled = false; button.textContent = "ارسال برای بررسی"; }
    }
  });

  // ثبت واقعی گزارش سؤال در پایگاه داده
  getElement("report-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const feedback = getElement("report-feedback");
    const formData = new FormData(form);

    if (feedback) {
      feedback.textContent = "در حال ثبت گزارش...";
      feedback.classList.remove("hidden", "auth-error");
    }
    if (button) { button.disabled = true; button.textContent = "در حال ثبت..."; }

    try {
      await invokeAtheriaProfileAction("submit_question_report", {
        question_id: lastAnsweredQuestionId || currentQuestion?.id || null,
        reason: String(formData.get("reason") || "").trim(),
        details: String(formData.get("details") || "").trim()
      });
      form.reset();
      getElement("report-modal")?.classList.add("hidden");
      showToast("گزارش سؤال در پایگاه داده ثبت شد.");
    } catch (error) {
      console.error("Question report error:", error);
      if (feedback) {
        feedback.textContent = error?.message || "ثبت گزارش انجام نشد.";
        feedback.classList.remove("hidden");
        feedback.classList.add("auth-error");
      }
    } finally {
      if (button) { button.disabled = false; button.textContent = "ثبت گزارش"; }
    }
  });
}

// ----------------------------------
// شروع برنامه
// ----------------------------------

function initAtheria() {
  initializeEitaaWebApp();
  pages = [...document.querySelectorAll(".page")];
  navItems = [...document.querySelectorAll(".nav-item")];
  syncEitaaBackButton("home");

  bindPageEvents();
  renderTip();

  ensureAtheriaSession()
    .then(async () => {
      console.info("نشست کاربر اتریا فعال است.");

      if (window.Eitaa?.WebApp) {
        try {
          const eitaaAuth = await verifyEitaaIdentityIfAvailable();
          if (eitaaAuth.verified) console.info("Eitaa identity was verified by the server.");
        } catch (eitaaAuthError) {
          console.error("Eitaa identity verification failed:", eitaaAuthError);
          showToast(eitaaAuthError?.message || "تأیید هویت ایتا انجام نشد.");
        }
      }

      loadQuestionCategories();
      await refreshAtheriaAccountStatus();
      try {
        await mergePendingGuestData();
      } catch (mergeError) {
        console.error("Pending guest history transfer failed:", mergeError);
      }
      await loadMyProfileSummary();
      await loadLeaderboard({ silent: true });
    })
    .catch(error => {
      console.error("Guest sign-in error:", error);
      showToast("ورود مهمان برقرار نشد؛ تنظیمات آریانِت را بررسی کن.");
      loadQuestionCategories();
    });
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initAtheria,
    { once: true }
  );
} else {
  initAtheria();
}
