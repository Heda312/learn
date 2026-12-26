import type {
  ChatMode,
  Difficulty,
  Domain,
  HintLevel,
  LabLevel,
  LearningEventType,
  Locale,
  PublicAssessmentQuestion,
  SkillNodeState,
  UnitStatus,
} from "@learnforge/shared";

export interface TranslationMessages {
  common: {
    appName: string;
    pageTitle: string;
    checkingSession: string;
    cancel: string;
    saving: string;
    backToDashboard: string;
    backToSkillMap: string;
    copy: string;
    copied: string;
    text: string;
    switchLanguageAria: string;
    switchThemeAria: string;
    themeLight: string;
    themeDark: string;
  };
  domains: {
    all: string;
    web: string;
    network: string;
    ml: string;
    short: Record<Domain, string>;
  };
  difficulties: Record<Difficulty, string>;
  unitStatuses: {
    notStarted: string;
  } & Record<UnitStatus, string>;
  skillStates: Record<SkillNodeState, string>;
  labLevels: Record<LabLevel, string>;
  runtimeLabels: Record<Domain, string>;
  eventLabels: Record<LearningEventType, string>;
  assessmentKinds: Record<PublicAssessmentQuestion["kind"], string>;
  auth: {
    subtitle: string;
    usernameLabel: string;
    usernamePlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    showPassword: string;
    hidePassword: string;
    invalidCredentialsError: string;
    rateLimitedError: string;
    unreachableError: string;
    verifying: string;
    signInButton: string;
    eyebrowBadge: string;
    securityFooter: string;
  };
  shell: {
    navDashboard: string;
    navWarmup: string;
    navMistakes: string;
    navSettings: string;
    syncedNotice: (paths: number, modules: number) => string;
    syncFailed: string;
    syncTooltip: string;
    syncLabel: string;
    vscodeConnected: string;
    vscodeOffline: string;
    vscodeConnectedTooltip: (workspacePath: string | null) => string;
    vscodeOfflineTooltip: string;
    aiTutor: string;
    lockSession: string;
    lockLabel: string;
    workbenchBadge: string;
    navigationHeading: string;
  };
  dashboard: {
    loadingPaths: string;
    loadFailed: string;
    loadProgressFailed: string;
    pathSwitcher: string;
    startWarmup: string;
    modulesSummary: (completed: number, total: number, percent: number) => string;
    done: string;
    remaining: string;
    modulesLeft: string;
    feynmanGates: string;
    labsLeft: string;
    posttests: string;
    capstones: string;
    milestones: string;
    modulesCompleted: (completed: number, total: number) => string;
    tabSkillMap: string;
    tabCompletedInventory: string;
  };
  skillMap: {
    empty: string;
    instruction: string;
  };
  inventory: {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptyDesc: string;
    startModule: (title: string) => string;
    completedHeading: (count: number) => string;
    inProgressHeading: (count: number) => string;
    receiptsHeading: (count: number) => string;
    colEvent: string;
    colModule: string;
    colUnit: string;
    colDetails: string;
    colTimestamp: string;
    scoreLabel: (score: number) => string;
    shaLabel: (sha: string) => string;
  };
  heatmap: {
    title: string;
    eventsCount: (count: number) => string;
    activeDaysCount: (count: number) => string;
    weekdays: readonly [string, string, string, string];
    cellTooltip: (dateKey: string, count: number) => string;
    less: string;
    more: string;
    recentEvents: string;
  };
  modulePage: {
    loading: string;
    loadFailed: string;
    notFound: string;
    hoursShort: (hours: number) => string;
    weightLegend: string;
    pretestTitle: string;
    bestScore: (score: number) => string;
    pretestDescPrefix: string;
    pretestDescMid: string;
    pretestDescSuffix: string;
    retakePretest: string;
    startPretest: string;
    theoryHeading: string;
    labsHeading: string;
    runtimePrefix: string;
    commitPrefix: string;
    askTutor: string;
    posttestTitle: string;
    posttestDescPrefix: string;
    posttestDescSuffix: string;
    retakePosttest: string;
    startPosttest: string;
    capstoneDescPrefix: string;
    capstoneDescSuffix: string;
    openGrillMe: string;
    rubricHeading: string;
  };
  mermaid: {
    title: string;
    showSource: string;
    hideSource: string;
    renderFailed: (error: string) => string;
    rendering: string;
    defaultError: string;
  };
  stepThrough: {
    invalidTitle: string;
    stepCounter: (current: number, total: number) => string;
    runtimeState: string;
    reset: string;
    prev: string;
    next: string;
  };
  feynman: {
    title: string;
    skippedBadge: string;
    passedBadge: string;
    awaitingBadge: string;
    placeholder: string;
    charsAutoSaved: (count: number) => string;
    openInTutor: string;
    checkExplanation: string;
    minLengthError: string;
    draftFeedback: (chars: number, mode: string) => string;
  };
  launchLab: {
    launching: string;
    launchButton: string;
    connected: string;
    offline: string;
    launchTooltip: (title: string, runtime: string) => string;
    offlineTooltip: string;
    offlineHelperPrefix: string;
    offlineHelperMid: string;
    offlineHelperInto: string;
    offlineHelperDocker: string;
    openedMessage: (moduleId: string, labId: string, isNetwork: boolean) => string;
    failedLaunch: string;
    failedDispatch: string;
  };
  tutor: {
    drawerAria: string;
    title: string;
    generalContext: string;
    closeAria: string;
    statusConnected: string;
    statusOffline: string;
    shortcutReady: string;
    modes: Record<ChatMode, { label: string; subtitle: string }>;
    hintLadder: string;
    hintLevels: Record<HintLevel, { label: string; desc: string }>;
    confirmL4: string;
    l4Warning: string;
    bridgeBannerTitle: string;
    bridgeBannerBeforeShortcut: string;
    bridgeBannerBetween: string;
    bridgeBannerPhase4: string;
    bridgeBannerAfter: string;
    senderYou: string;
    senderYouEditor: string;
    senderTutor: (mode: ChatMode) => string;
    inputPlaceholderGrill: string;
    inputPlaceholderDefault: string;
    send: string;
    snapshotNoFile: string;
    snapshotNoSlice: string;
    snapshotErrors: (count: number) => string;
    snapshotWarnings: (count: number) => string;
    snapshotTerminalAttached: string;
    editorBridgeReply: (file: string | null, diagCount: number) => string;
    webOfflineNote: string;
    webPulledSnapshotNote: (file: string | null, diagCount: number) => string;
    webFallbackNote: string;
    webBridgeReply: (
      mode: ChatMode,
      moduleId: string,
      unitId: string,
      hintLevel: HintLevel,
      snapshotNote: string,
    ) => string;
  };
  assessmentCard: {
    language: (lang: string) => string;
    selectedLines: (lines: string) => string;
    clickBuggyLines: string;
    parsonsInstruction: string;
    moveStepUp: (step: number) => string;
    moveStepDown: (step: number) => string;
    fillBlankLabel: string;
    fillBlankPlaceholder: string;
    correct: string;
    incorrect: string;
    explanationLabel: string;
  };
  assessmentPage: {
    invalidRoute: string;
    loadFailed: string;
    submitFailed: string;
    answerAllError: string;
    loading: string;
    unavailable: string;
    backTo: (title: string) => string;
    answeredCount: (answered: number, total: number) => string;
    pretestLabel: string;
    posttestLabel: string;
    pretestDesc: (threshold: number) => string;
    posttestDesc: (threshold: number) => string;
    scoreHeader: (score: number, passed: boolean) => string;
    correctCount: (correct: number, total: number, threshold: number) => string;
    retake: string;
    returnToModule: string;
    skippedBannerPrefix: (threshold: number) => string;
    skippedBannerSuffix: string;
    readyToGrade: string;
    remainingQuestions: (count: number) => string;
    grading: string;
    submitPretest: string;
    submitPosttest: string;
  };
  warmupPage: {
    loading: string;
    loadFailed: string;
    submitFailed: string;
    answerAllError: string;
    badge: string;
    title: string;
    subtitle: (available: number) => string;
    refreshSet: string;
    recordedPrefix: string;
    mistakesReviewed: string;
    questionScore: string;
    nextSet: string;
    empty: string;
    mistakeRecallBadge: string;
    reviewedTimes: (count: number) => string;
    symptomPrompt: string;
    rootCause: string;
    takeaway: string;
    revealButton: string;
    markReviewedCheckbox: string;
    completeButton: string;
  };
  mistakesPage: {
    loadFailed: string;
    saveFailed: string;
    updateFailed: string;
    deleteFailed: string;
    badge: string;
    title: string;
    exportMd: string;
    logMistake: string;
    moduleIdLabel: string;
    domainLabel: string;
    topicTagLabel: string;
    topicTagPlaceholder: string;
    symptomLabel: string;
    rootCauseLabel: string;
    takeawayLabel: string;
    saveEntry: string;
    loading: string;
    empty: string;
    reviewsCount: (count: number) => string;
    markReviewed: string;
    deleteAria: (id: number) => string;
  };
  settingsPage: {
    badge: string;
    title: string;
    subtitle: string;
    passwordSectionTitle: string;
    passwordSectionDesc: string;
    ownerAccountLabel: string;
    currentPasswordLabel: string;
    currentPasswordPlaceholder: string;
    newPasswordLabel: string;
    newPasswordPlaceholder: string;
    confirmPasswordLabel: string;
    confirmPasswordPlaceholder: string;
    minLengthHelper: string;
    mismatchError: string;
    minLengthError: string;
    wrongCurrentError: string;
    samePasswordError: string;
    updateFailed: string;
    updateSuccess: string;
    updateButton: string;
    updatingButton: string;
    appearanceTitle: string;
    appearanceDesc: string;
    themeLabel: string;
    languageLabel: string;
    sessionTitle: string;
    sessionDesc: string;
    signOutButton: string;
  };
}

export const translations: Record<Locale, TranslationMessages> = {
  id: {
    common: {
      appName: "LearnForge",
      pageTitle: "LearnForge — Meja Kerja Rekayasa Pribadi",
      checkingSession: "Memeriksa sesi LearnForge...",
      cancel: "Batal",
      saving: "Menyimpan...",
      backToDashboard: "Kembali ke Dasbor",
      backToSkillMap: "Kembali ke Peta Keahlian",
      copy: "Salin",
      copied: "Disalin",
      text: "teks",
      switchLanguageAria: "Ganti bahasa antarmuka",
      switchThemeAria: "Ganti mode terang atau gelap",
      themeLight: "Terang",
      themeDark: "Gelap",
    },
    domains: {
      all: "Semua Domain",
      web: "Pengembangan Web",
      network: "Jaringan",
      ml: "AI / ML",
      short: {
        web: "Web",
        network: "Jaringan",
        ml: "ML",
      },
    },
    difficulties: {
      beginner: "pemula",
      intermediate: "menengah",
      advanced: "lanjutan",
    },
    unitStatuses: {
      notStarted: "belum dimulai",
      in_progress: "sedang berjalan",
      passed: "lulus",
      skipped: "dilewati",
      mastered: "dikuasai",
    },
    skillStates: {
      locked: "Terkunci",
      in_progress: "Sedang Berjalan",
      passed: "Lulus",
      mastered: "Dikuasai",
    },
    labLevels: {
      under_the_hood: "Lab 0: Di Balik Layar",
      clean_build: "Kasus 1: Implementasi Bersih",
      messy_reality: "Kasus 2: Realitas Berantakan",
      production_fire: "Kasus 3: Insiden Produksi",
    },
    runtimeLabels: {
      web: "Runtime Web / Node Lokal",
      network: "Topologi Break-Fix Docker Compose",
      ml: "Notebook Lokal / Jembatan Colab",
    },
    eventLabels: {
      feynman_passed: "Gerbang Feynman Lulus",
      lab_passed: "Lab Lulus",
      posttest_passed: "Post-test Lulus",
      capstone_mastered: "Capstone Dikuasai",
      warmup_done: "Pemanasan 5 Menit Selesai",
    },
    assessmentKinds: {
      spot_the_bug: "Temukan Bug",
      parsons_order: "Urutan Parsons",
      config_fix: "Perbaikan Konfigurasi",
      scenario_choice: "Pilihan Skenario",
    },
    auth: {
      subtitle:
        "Masuk dengan kredensial pemilik untuk mengakses modul, lab, dan progres belajar.",
      usernameLabel: "Username",
      usernamePlaceholder: "Masukkan username",
      passwordLabel: "Password",
      passwordPlaceholder: "Masukkan password Anda",
      showPassword: "Tampilkan password",
      hidePassword: "Sembunyikan password",
      invalidCredentialsError: "Username atau password tidak sesuai.",
      rateLimitedError:
        "Terlalu banyak percobaan login gagal. Coba lagi dalam beberapa menit.",
      unreachableError:
        "Tidak dapat terhubung ke server LearnForge. Pastikan server sedang berjalan.",
      verifying: "Memverifikasi...",
      signInButton: "Masuk",
      eyebrowBadge: "LEARNFORGE",
      securityFooter:
        "Dilindungi hashing Scrypt, cookie sesi HttpOnly SameSite=Lax, dan pembatasan percobaan login.",
    },
    shell: {
      navDashboard: "Dasbor",
      navWarmup: "Pemanasan 5 Menit",
      navMistakes: "Catatan Kesalahan",
      navSettings: "Pengaturan",
      syncedNotice: (paths, modules) =>
        `Tersinkronisasi ${paths} jalur, ${modules} modul`,
      syncFailed: "Sinkronisasi kurikulum gagal",
      syncTooltip: "Sinkronkan kurikulum dari CURRICULUM_DIR",
      syncLabel: "Sinkron",
      vscodeConnected: "Terhubung",
      vscodeOffline: "Terputus",
      vscodeConnectedTooltip: (workspacePath) =>
        `VS Code Terhubung${workspacePath ? ` (${workspacePath})` : ""}. Klik untuk memuat ulang.`,
      vscodeOfflineTooltip:
        "Ekstensi VS Code sedang offline. Hubungkan apps/vscode-ext untuk mengaktifkan Pull-on-Ask dan Buka Lab 1-Klik.",
      aiTutor: "Tutor AI",
      lockSession: "Keluar / Kunci sesi",
      lockLabel: "Keluar",
      workbenchBadge: "COMMAND CENTER",
      navigationHeading: "Navigasi",
    },
    dashboard: {
      loadingPaths: "Memuat jalur pembelajaran...",
      loadFailed: "Gagal memuat data dasbor.",
      loadProgressFailed: "Gagal memuat progres jalur pembelajaran.",
      pathSwitcher: "Pemilih Jalur Pembelajaran",
      startWarmup: "Mulai Pemanasan 5 Menit",
      modulesSummary: (completed, total, percent) =>
        `${completed}/${total} modul • ${percent}%`,
      done: "selesai",
      remaining: "tersisa",
      modulesLeft: "Modul Tersisa",
      feynmanGates: "Gerbang Feynman",
      labsLeft: "Lab Tersisa",
      posttests: "Post-test",
      capstones: "Capstone",
      milestones: "Tahapan",
      modulesCompleted: (completed, total) =>
        `${completed}/${total} modul selesai`,
      tabSkillMap: "Peta Keahlian Interaktif",
      tabCompletedInventory: "Inventaris Selesai",
    },
    skillMap: {
      empty: "Tidak ada modul yang ditemukan pada jalur pembelajaran ini.",
      instruction:
        "Klik simpul modul mana pun untuk membuka pelajaran, lab, dan asesmen.",
    },
    inventory: {
      title: "Inventaris Selesai & Terverifikasi",
      subtitle:
        "Modul dan unit teruji yang dihitung secara dinamis dari catatan progres SQLite Anda.",
      emptyTitle:
        "Belum ada modul atau unit yang selesai tercatat untuk filter ini.",
      emptyDesc:
        "Selesaikan Pre-test modul (≥80% melewati unit dasar), gerbang Feynman, lab, post-test, atau capstone untuk mengisi inventaris Anda.",
      startModule: (title) => `Mulai ${title}`,
      completedHeading: (count) => `Modul Selesai & Dikuasai (${count})`,
      inProgressHeading: (count) =>
        `Modul Berjalan dengan Unit Selesai (${count})`,
      receiptsHeading: (count) => `Bukti Penyelesaian Terverifikasi (${count})`,
      colEvent: "Kejadian",
      colModule: "Modul",
      colUnit: "Unit",
      colDetails: "Detail",
      colTimestamp: "Waktu",
      scoreLabel: (score) => `skor ${score}%`,
      shaLabel: (sha) => `sha ${sha}`,
    },
    heatmap: {
      title: "Catatan Aktivitas (20 Minggu Terakhir)",
      eventsCount: (count) => `${count} kejadian`,
      activeDaysCount: (count) => `${count} hari aktif`,
      weekdays: ["Min", "Sel", "Kam", "Sab"],
      cellTooltip: (dateKey, count) => `${dateKey}: ${count} kejadian belajar`,
      less: "Sedikit",
      more: "Banyak",
      recentEvents: "Kejadian Belajar Terbaru",
    },
    modulePage: {
      loading: "Memuat modul...",
      loadFailed: "Gagal memuat detail modul.",
      notFound: "Modul tidak ditemukan.",
      hoursShort: (hours) => `~${hours}j`,
      weightLegend:
        "10% Feynman • 40% Lab • 20% Post-test • 30% Capstone",
      pretestTitle: "Pre-test Diagnostik",
      bestScore: (score) => `Terbaik: ${score}%`,
      pretestDescPrefix: "Raih skor",
      pretestDescMid:
        "untuk menandai otomatis unit dasar Feynman & Di Balik Layar/Implementasi Bersih sebagai",
      pretestDescSuffix: ".",
      retakePretest: "Ulangi Pre-test",
      startPretest: "Mulai Pre-test",
      theoryHeading: "Teori & Mekanisme Visual",
      labsHeading: "Lab Praktik (Workspace VS Code)",
      runtimePrefix: "runtime:",
      commitPrefix: "commit",
      askTutor: "Tanya Tutor",
      posttestTitle: "Post-test Praktik Interaktif (bobot 20%)",
      posttestDescPrefix:
        "Asesmen terapan tanpa Web IDE (Temukan Bug, Urutan Parsons, Perbaikan Konfigurasi, Pilihan Skenario). Ambang lulus:",
      posttestDescSuffix: ".",
      retakePosttest: "Ulangi Post-test",
      startPosttest: "Mulai Post-test",
      capstoneDescPrefix:
        "Bobot modul 30% • Lulus CI GitHub Actions membuka tinjauan diff AI Grill Me untuk mencapai status",
      capstoneDescSuffix: ".",
      openGrillMe: "Buka Mode Grill Me",
      rubricHeading: "Kriteria Rubrik Kelulusan",
    },
    mermaid: {
      title: "Diagram Arsitektur Mermaid",
      showSource: "Sumber",
      hideSource: "Sembunyikan Sumber",
      renderFailed: (error) => `Gagal merender diagram: ${error}`,
      rendering: "Merender diagram Mermaid...",
      defaultError: "Tidak dapat merender diagram Mermaid.",
    },
    stepThrough: {
      invalidTitle: "Blok Step-Through Tidak Valid",
      stepCounter: (current, total) => `Langkah ${current} / ${total}`,
      runtimeState: "Status Runtime",
      reset: "Atur Ulang",
      prev: "Sebelumnya",
      next: "Berikutnya",
    },
    feynman: {
      title: "Gerbang Konseptual Feynman",
      skippedBadge: "Dilewati via Pre-test",
      passedBadge: "Gerbang Lulus",
      awaitingBadge: "Menunggu Penjelasan (bobot 10%)",
      placeholder:
        "Jelaskan mekanisme sebab-akibatnya dalam 2–3 kalimat dengan bahasa Anda sendiri...",
      charsAutoSaved: (count) =>
        `${count} karakter • draf tersimpan otomatis secara lokal`,
      openInTutor: "Buka di Panel Tutor",
      checkExplanation: "Periksa Penjelasan",
      minLengthError:
        "Tulis minimal 2–3 kalimat yang jelas untuk menjelaskan mekanisme sebab-akibatnya sebelum mengirim.",
      draftFeedback: (chars, mode) =>
        `Draf disimpan secara lokal (${chars} karakter). Evaluasi Feynman AI langsung terhubung melalui /api/chat (mode: "${mode}") di Fase 4. Skor ≥80% pada Pre-test juga langsung menandai gerbang Feynman dasar sebagai dilewati.`,
    },
    launchLab: {
      launching: "Membuka di VS Code...",
      launchButton: "Buka Lab di VS Code",
      connected: "Terhubung",
      offline: "Terputus",
      launchTooltip: (title, runtime) =>
        `Buka ${title} di VS Code (${runtime})`,
      offlineTooltip:
        "Hubungkan Ekstensi VS Code untuk mengaktifkan buka lab 1-klik",
      offlineHelperPrefix: "Hubungkan jembatan",
      offlineHelperMid: "di VS Code untuk mengunduh",
      offlineHelperInto: "ke dalam",
      offlineHelperDocker: "dan menjalankan docker compose up -d",
      openedMessage: (moduleId, labId, isNetwork) =>
        `Berhasil membuka modules/${moduleId}/${labId}/ di VS Code${
          isNetwork ? " dan menjalankan docker compose up -d" : ""
        }.`,
      failedLaunch: "VS Code gagal membuka lab.",
      failedDispatch: "Gagal mengirim perintah LAUNCH_LAB.",
    },
    tutor: {
      drawerAria: "Panel Tutor AI",
      title: "Tutor AI LearnForge",
      generalContext: "Konteks Meja Kerja Umum",
      closeAria: "Tutup panel Tutor AI",
      statusConnected: "VS Code Terhubung — Pull-on-Ask aktif",
      statusOffline: "VS Code Terputus — Snapshot editor tidak tersedia",
      shortcutReady: "Alt+A siap",
      modes: {
        tutor: {
          label: "Tutor AI",
          subtitle: "Pull-on-Ask + Tangga Petunjuk (L1–L4)",
        },
        feynman: {
          label: "Feynman",
          subtitle: "Cek konsep sebelum lab",
        },
        grill_me: {
          label: "Grill Me",
          subtitle: "Tinjauan arsitektur diff capstone",
        },
      },
      hintLadder: "Tangga Petunjuk",
      hintLevels: {
        1: { label: "L1", desc: "Arah konsep" },
        2: { label: "L2", desc: "Baris / konflik logika" },
        3: { label: "L3", desc: "Pola serupa / pseudocode" },
        4: { label: "L4", desc: "Solusi lengkap (konfirmasi)" },
      },
      confirmL4: "Konfirmasi pembukaan solusi lengkap (pengaman L4)",
      l4Warning:
        "Centang konfirmasi pembukaan L4 di atas sebelum meminta kode lengkap.",
      bridgeBannerTitle: "Jembatan WebSocket Pull-on-Ask Aktif (Fase 3)",
      bridgeBannerBeforeShortcut: "Bertanya di sini atau menekan",
      bridgeBannerBetween:
        "di VS Code akan mengambil snapshot Layer 1 secara presisi (±25 baris, diagnostik LSP, buffer terminal 50 baris). Tutor LLM kompatibel OpenAI + Feynman + Grill Me terhubung pada",
      bridgeBannerPhase4: "Fase 4",
      bridgeBannerAfter: ".",
      senderYou: "Anda",
      senderYouEditor: "Anda (VS Code Alt+A)",
      senderTutor: (mode) => `Tutor (${mode})`,
      inputPlaceholderGrill: "Tanyakan tentang diff capstone Anda...",
      inputPlaceholderDefault: "Ajukan pertanyaan debugging yang terfokus...",
      send: "Kirim",
      snapshotNoFile: "(tidak ada file aktif)",
      snapshotNoSlice: "tanpa potongan",
      snapshotErrors: (count) => `${count} error`,
      snapshotWarnings: (count) => `${count} peringatan`,
      snapshotTerminalAttached: "log terminal terlampir",
      editorBridgeReply: (file, diagCount) => {
        const diagSummary =
          diagCount > 0 ? ` dan ${diagCount} diagnostik LSP` : "";
        return `[Jembatan Aktif Fase 3] Menerima pertanyaan Alt+A beserta snapshot Layer 1 dari ${file ?? "editor"}${diagSummary}. Balasan LLM Tangga Petunjuk otomatis aktif di Fase 4.`;
      },
      webOfflineNote: "VS Code sedang offline (tidak ada snapshot editor terlampir).",
      webPulledSnapshotNote: (file, diagCount) =>
        `Berhasil mengambil snapshot Layer 1 langsung (${file ?? "tanpa file"}, ${diagCount} diagnostik).`,
      webFallbackNote: "Permintaan snapshot menggunakan fallback dengan aman.",
      webBridgeReply: (mode, moduleId, unitId, hintLevel, snapshotNote) =>
        `[Jembatan Aktif Fase 3] Menyiapkan permintaan ${mode} untuk ${moduleId}/${unitId} pada Tingkat Petunjuk L${hintLevel}. ${snapshotNote} Orkestrator AI kompatibel OpenAI terhubung di Fase 4.`,
    },
    assessmentCard: {
      language: (lang) => `Bahasa: ${lang}`,
      selectedLines: (lines) => `Baris terpilih: ${lines}`,
      clickBuggyLines: "Klik baris yang mengandung bug",
      parsonsInstruction:
        "Seret item atau gunakan tombol Atas / Bawah untuk menyusun langkah dari awal ke akhir.",
      moveStepUp: (step) => `Geser langkah ${step} ke atas`,
      moveStepDown: (step) => `Geser langkah ${step} ke bawah`,
      fillBlankLabel: "Isi bagian yang kosong",
      fillBlankPlaceholder:
        "Masukkan token, literal, atau nilai konfigurasi yang tepat...",
      correct: "Benar",
      incorrect: "Salah",
      explanationLabel: "Penjelasan: ",
    },
    assessmentPage: {
      invalidRoute: "Rute asesmen tidak valid.",
      loadFailed: "Gagal memuat asesmen.",
      submitFailed: "Pengiriman asesmen gagal.",
      answerAllError: "Jawab seluruh pertanyaan sebelum mengirim.",
      loading: "Memuat asesmen interaktif...",
      unavailable: "Asesmen tidak tersedia.",
      backTo: (title) => `Kembali ke ${title}`,
      answeredCount: (answered, total) => `${answered} / ${total} terjawab`,
      pretestLabel: "Pre-test Diagnostik",
      posttestLabel: "Post-test Praktik Interaktif",
      pretestDesc: (threshold) =>
        `Raih skor ≥ ${threshold}% untuk menandai otomatis unit dasar Feynman & Di Balik Layar/Implementasi Bersih sebagai dilewati.`,
      posttestDesc: (threshold) =>
        `Raih skor ≥ ${threshold}% untuk lulus Post-test (bobot modul 20%).`,
      scoreHeader: (score, passed) =>
        `Skor: ${score}% — ${passed ? "Lulus" : "Di Bawah Ambang Batas"}`,
      correctCount: (correct, total, threshold) =>
        `${correct} dari ${total} pertanyaan benar (ambang lulus: ${threshold}%).`,
      retake: "Ulangi",
      returnToModule: "Kembali ke Modul",
      skippedBannerPrefix: (threshold) =>
        `Pre-test lulus (≥${threshold}%): Unit dasar Feynman & Di Balik Layar/Implementasi Bersih telah ditandai`,
      skippedBannerSuffix: "pada progres Anda!",
      readyToGrade: "Seluruh pertanyaan sudah terjawab. Siap dinilai.",
      remainingQuestions: (count) =>
        `Selesaikan ${count} pertanyaan lagi untuk mengirim.`,
      grading: "Menilai...",
      submitPretest: "Kirim Pre-test",
      submitPosttest: "Kirim Post-test",
    },
    warmupPage: {
      loading: "Memilih item pemanasan pengulangan berjarak...",
      loadFailed: "Gagal memuat item pemanasan.",
      submitFailed: "Gagal menyimpan sesi pemanasan.",
      answerAllError:
        "Harap jawab seluruh pertanyaan pemanasan sebelum menyelesaikan sesi.",
      badge: "Pemanasan Pengulangan Berjarak 5 Menit",
      title: "Ingatan Aktif & Diagnostik",
      subtitle: (available) =>
        `Mengambil hingga 3 item prioritas dari Catatan Kesalahan dan soal Post-test sebelumnya (${available} tersedia di kumpulan).`,
      refreshSet: "Muat Set Baru",
      recordedPrefix: "Pemanasan tercatat:",
      mistakesReviewed: "kesalahan ditinjau",
      questionScore: "Skor pertanyaan:",
      nextSet: "Set Pemanasan Berikutnya",
      empty:
        "Belum ada item pemanasan tersedia. Selesaikan tes modul atau catat kesalahan terlebih dahulu untuk membangun antrean pengulangan berjarak Anda.",
      mistakeRecallBadge: "Ingatan Kesalahan",
      reviewedTimes: (count) => `Ditinjau ${count}x`,
      symptomPrompt:
        "Gejala — Bisakah Anda mengingat akar masalah dan solusinya?",
      rootCause: "Akar Masalah",
      takeaway: "Pelajaran Utama",
      revealButton: "Tampilkan Akar Masalah & Pelajaran Utama",
      markReviewedCheckbox:
        "Tandai kesalahan sudah ditinjau pada pemanasan ini",
      completeButton: "Selesaikan Pemanasan 5 Menit",
    },
    mistakesPage: {
      loadFailed: "Gagal memuat catatan kesalahan.",
      saveFailed: "Tidak dapat menyimpan catatan kesalahan.",
      updateFailed: "Gagal memperbarui catatan kesalahan.",
      deleteFailed: "Gagal menghapus catatan kesalahan.",
      badge: "Catatan Kesalahan Berulang",
      title: "Buku Catatan Debugging Rekayasa",
      exportMd: "Ekspor .md",
      logMistake: "Catat Kesalahan",
      moduleIdLabel: "ID Modul (kebab-case)",
      domainLabel: "Domain",
      topicTagLabel: "Tag Topik",
      topicTagPlaceholder: "mis. content-length",
      symptomLabel: "Gejala",
      rootCauseLabel: "Akar Masalah",
      takeawayLabel: "Pelajaran Utama",
      saveEntry: "Simpan Catatan Kesalahan",
      loading: "Memuat catatan kesalahan...",
      empty:
        "Belum ada catatan kesalahan yang terekam. Catat pelajaran debugging di atas atau biarkan Tutor AI Fase 4 merangkum pola kesalahan secara otomatis.",
      reviewsCount: (count) => `Tinjauan: ${count}`,
      markReviewed: "Tandai Ditinjau",
      deleteAria: (id) => `Hapus catatan kesalahan ${id}`,
    },
    settingsPage: {
      badge: "Pengaturan Akun & Tampilan",
      title: "Pengaturan",
      subtitle:
        "Kelola kata sandi pemilik, tema antarmuka, bahasa, dan sesi aktif.",
      passwordSectionTitle: "Ganti Password",
      passwordSectionDesc:
        "Password baru disimpan secara aman menggunakan Scrypt di SQLite dan otomatis membatalkan sesi lama di perangkat lain.",
      ownerAccountLabel: "Akun Pemilik",
      currentPasswordLabel: "Password Saat Ini",
      currentPasswordPlaceholder: "Masukkan password saat ini",
      newPasswordLabel: "Password Baru",
      newPasswordPlaceholder: "Minimal 8 karakter",
      confirmPasswordLabel: "Konfirmasi Password Baru",
      confirmPasswordPlaceholder: "Ulangi password baru",
      minLengthHelper: "Gunakan minimal 8 karakter yang sulit ditebak.",
      mismatchError: "Konfirmasi password baru tidak cocok.",
      minLengthError: "Password baru minimal harus terdiri dari 8 karakter.",
      wrongCurrentError: "Password saat ini tidak sesuai.",
      samePasswordError: "Password baru harus berbeda dari password saat ini.",
      updateFailed: "Gagal memperbarui password.",
      updateSuccess:
        "Password berhasil diperbarui. Sesi Anda tetap aktif di browser ini.",
      updateButton: "Simpan Password Baru",
      updatingButton: "Menyimpan...",
      appearanceTitle: "Tampilan & Bahasa",
      appearanceDesc:
        "Sesuaikan mode warna Light/Dark serta bahasa antarmuka LearnForge.",
      themeLabel: "Mode Tema",
      languageLabel: "Bahasa Antarmuka",
      sessionTitle: "Keamanan Sesi",
      sessionDesc:
        "Akhiri sesi browser saat ini dan kembali ke layar masuk LearnForge.",
      signOutButton: "Keluar dari Sesi",
    },
  },
  en: {
    common: {
      appName: "LearnForge",
      pageTitle: "LearnForge — Personal Engineering Workbench",
      checkingSession: "Checking LearnForge session...",
      cancel: "Cancel",
      saving: "Saving...",
      backToDashboard: "Back to Dashboard",
      backToSkillMap: "Back to Skill Map",
      copy: "Copy",
      copied: "Copied",
      text: "text",
      switchLanguageAria: "Switch interface language",
      switchThemeAria: "Switch light or dark theme",
      themeLight: "Light",
      themeDark: "Dark",
    },
    domains: {
      all: "All Domains",
      web: "Web Dev",
      network: "Networking",
      ml: "AI / ML",
      short: {
        web: "Web",
        network: "Network",
        ml: "ML",
      },
    },
    difficulties: {
      beginner: "beginner",
      intermediate: "intermediate",
      advanced: "advanced",
    },
    unitStatuses: {
      notStarted: "not started",
      in_progress: "in_progress",
      passed: "passed",
      skipped: "skipped",
      mastered: "mastered",
    },
    skillStates: {
      locked: "Locked",
      in_progress: "In Progress",
      passed: "Passed",
      mastered: "Mastered",
    },
    labLevels: {
      under_the_hood: "Lab 0: Under the Hood",
      clean_build: "Case 1: Clean Build",
      messy_reality: "Case 2: Messy Reality",
      production_fire: "Case 3: Production Fire",
    },
    runtimeLabels: {
      web: "Local Web / Node Runtime",
      network: "Docker Compose Break-Fix Topology",
      ml: "Local Notebook / Colab Bridge",
    },
    eventLabels: {
      feynman_passed: "Feynman Gate Passed",
      lab_passed: "Lab Passed",
      posttest_passed: "Post-test Passed",
      capstone_mastered: "Capstone Mastered",
      warmup_done: "5-Min Warmup Completed",
    },
    assessmentKinds: {
      spot_the_bug: "Spot the Bug",
      parsons_order: "Parsons Order",
      config_fix: "Config Fix",
      scenario_choice: "Scenario Choice",
    },
    auth: {
      subtitle:
        "Sign in with your owner credentials to manage modules, labs, and learning progress.",
      usernameLabel: "Username",
      usernamePlaceholder: "Enter username",
      passwordLabel: "Password",
      passwordPlaceholder: "Enter your password",
      showPassword: "Show password",
      hidePassword: "Hide password",
      invalidCredentialsError: "Invalid username or password.",
      rateLimitedError:
        "Too many failed login attempts. Please try again in a few minutes.",
      unreachableError:
        "Unable to reach LearnForge server. Verify it is running.",
      verifying: "Verifying...",
      signInButton: "Sign In",
      eyebrowBadge: "LEARNFORGE",
      securityFooter:
        "Protected with Scrypt password hashing, HttpOnly SameSite=Lax cookie, and login rate limiting.",
    },
    shell: {
      navDashboard: "Dashboard",
      navWarmup: "5-Min Warmup",
      navMistakes: "Mistake Log",
      navSettings: "Settings",
      syncedNotice: (paths, modules) =>
        `Synced ${paths} path(s), ${modules} module(s)`,
      syncFailed: "Curriculum sync failed",
      syncTooltip: "Sync curriculum from CURRICULUM_DIR",
      syncLabel: "Sync",
      vscodeConnected: "Connected",
      vscodeOffline: "Offline",
      vscodeConnectedTooltip: (workspacePath) =>
        `VS Code Connected${workspacePath ? ` (${workspacePath})` : ""}. Click to refresh.`,
      vscodeOfflineTooltip:
        "VS Code Extension offline. Connect apps/vscode-ext to enable Pull-on-Ask and 1-Click Lab Launch.",
      aiTutor: "AI Tutor",
      lockSession: "Sign out / Lock session",
      lockLabel: "Sign Out",
      workbenchBadge: "COMMAND CENTER",
      navigationHeading: "Navigation",
    },
    dashboard: {
      loadingPaths: "Loading learning paths...",
      loadFailed: "Failed to load dashboard data.",
      loadProgressFailed: "Failed to load learning path progress.",
      pathSwitcher: "Learning Path Switcher",
      startWarmup: "Start 5-Min Warmup",
      modulesSummary: (completed, total, percent) =>
        `${completed}/${total} modules • ${percent}%`,
      done: "done",
      remaining: "remaining",
      modulesLeft: "Modules Left",
      feynmanGates: "Feynman Gates",
      labsLeft: "Labs Left",
      posttests: "Post-tests",
      capstones: "Capstones",
      milestones: "Milestones",
      modulesCompleted: (completed, total) =>
        `${completed}/${total} modules completed`,
      tabSkillMap: "Interactive Skill Map",
      tabCompletedInventory: "Completed Inventory",
    },
    skillMap: {
      empty: "No modules found in this learning path.",
      instruction:
        "Click any module node to inspect lessons, labs, and assessments.",
    },
    inventory: {
      title: "Completed & Verified Inventory",
      subtitle:
        "Modules and graded units computed dynamically from your SQLite progress records.",
      emptyTitle: "No completed modules or units recorded for this filter yet.",
      emptyDesc:
        "Complete a module Pre-test (≥80% skips basic units), Feynman gate, lab, post-test, or capstone to populate your inventory.",
      startModule: (title) => `Start ${title}`,
      completedHeading: (count) => `Completed & Mastered Modules (${count})`,
      inProgressHeading: (count) =>
        `In-Progress Modules With Completed Units (${count})`,
      receiptsHeading: (count) => `Verified Completion Receipts (${count})`,
      colEvent: "Event",
      colModule: "Module",
      colUnit: "Unit",
      colDetails: "Details",
      colTimestamp: "Timestamp",
      scoreLabel: (score) => `score ${score}%`,
      shaLabel: (sha) => `sha ${sha}`,
    },
    heatmap: {
      title: "Activity Log (Last 20 Weeks)",
      eventsCount: (count) => `${count} events`,
      activeDaysCount: (count) => `${count} active days`,
      weekdays: ["Sun", "Tue", "Thu", "Sat"],
      cellTooltip: (dateKey, count) =>
        `${dateKey}: ${count} learning event${count === 1 ? "" : "s"}`,
      less: "Less",
      more: "More",
      recentEvents: "Recent Learning Events",
    },
    modulePage: {
      loading: "Loading module...",
      loadFailed: "Failed to load module details.",
      notFound: "Module not found.",
      hoursShort: (hours) => `~${hours}h`,
      weightLegend: "10% Feynman • 40% Labs • 20% Post-test • 30% Capstone",
      pretestTitle: "Diagnostic Pre-test",
      bestScore: (score) => `Best: ${score}%`,
      pretestDescPrefix: "Score",
      pretestDescMid:
        "to automatically mark basic Feynman & Under-the-Hood/Clean-Build units as",
      pretestDescSuffix: ".",
      retakePretest: "Retake Pre-test",
      startPretest: "Start Pre-test",
      theoryHeading: "Theory & Visual Mechanics",
      labsHeading: "Hands-On Labs (VS Code Workspace)",
      runtimePrefix: "runtime:",
      commitPrefix: "commit",
      askTutor: "Ask Tutor",
      posttestTitle: "Interactive Practical Post-test (20% weight)",
      posttestDescPrefix:
        "Zero-IDE applied assessment (Spot the Bug, Parsons Order, Config Fix, Scenario Choice). Pass threshold:",
      posttestDescSuffix: ".",
      retakePosttest: "Retake Post-test",
      startPosttest: "Start Post-test",
      capstoneDescPrefix:
        "30% module weight • Passing GitHub Actions CI unlocks AI Grill Me diff review to reach",
      capstoneDescSuffix: ".",
      openGrillMe: "Open Grill Me Mode",
      rubricHeading: "Acceptance Rubric Criteria",
    },
    mermaid: {
      title: "Mermaid Architecture Diagram",
      showSource: "Source",
      hideSource: "Hide Source",
      renderFailed: (error) => `Diagram render failed: ${error}`,
      rendering: "Rendering Mermaid diagram...",
      defaultError: "Unable to render Mermaid diagram.",
    },
    stepThrough: {
      invalidTitle: "Invalid Step-Through Block",
      stepCounter: (current, total) => `Step ${current} / ${total}`,
      runtimeState: "Runtime State",
      reset: "Reset",
      prev: "Prev",
      next: "Next",
    },
    feynman: {
      title: "Feynman Conceptual Gate",
      skippedBadge: "Skipped via Pre-test",
      passedBadge: "Gate Passed",
      awaitingBadge: "Awaiting Explanation (10% weight)",
      placeholder:
        "Explain the causal mechanism in 2–3 sentences in your own words...",
      charsAutoSaved: (count) => `${count} characters • draft auto-saved locally`,
      openInTutor: "Open in Tutor Drawer",
      checkExplanation: "Check Explanation",
      minLengthError:
        "Write at least 2–3 clear sentences explaining the underlying causal mechanism before submitting.",
      draftFeedback: (chars, mode) =>
        `Draft saved locally (${chars} chars). Live AI Feynman evaluation connects via /api/chat (mode: "${mode}") in Phase 4. Scoring ≥80% on the Pre-test also marks basic Feynman gates as skipped right now.`,
    },
    launchLab: {
      launching: "Launching in VS Code...",
      launchButton: "Launch Lab in VS Code",
      connected: "Connected",
      offline: "Offline",
      launchTooltip: (title, runtime) =>
        `Launch ${title} in VS Code (${runtime})`,
      offlineTooltip: "Connect VS Code Extension to enable 1-click lab launch",
      offlineHelperPrefix: "Connect the",
      offlineHelperMid: "bridge in VS Code to download",
      offlineHelperInto: "into",
      offlineHelperDocker: "and run docker compose up -d",
      openedMessage: (moduleId, labId, isNetwork) =>
        `Opened modules/${moduleId}/${labId}/ in VS Code${
          isNetwork ? " and started docker compose up -d" : ""
        }.`,
      failedLaunch: "VS Code failed to launch lab.",
      failedDispatch: "Failed to dispatch LAUNCH_LAB.",
    },
    tutor: {
      drawerAria: "AI Tutor Drawer",
      title: "LearnForge AI Tutor",
      generalContext: "General Workbench Context",
      closeAria: "Close AI Tutor drawer",
      statusConnected: "VS Code Connected — Pull-on-Ask live",
      statusOffline: "VS Code Offline — Editor snapshot unavailable",
      shortcutReady: "Alt+A ready",
      modes: {
        tutor: {
          label: "AI Tutor",
          subtitle: "Pull-on-Ask + Hint Ladder (L1–L4)",
        },
        feynman: {
          label: "Feynman",
          subtitle: "Conceptual check before labs",
        },
        grill_me: {
          label: "Grill Me",
          subtitle: "Capstone diff architecture review",
        },
      },
      hintLadder: "Hint Ladder",
      hintLevels: {
        1: { label: "L1", desc: "Concept direction" },
        2: { label: "L2", desc: "Line / logic conflict" },
        3: { label: "L3", desc: "Similar pattern / pseudocode" },
        4: { label: "L4", desc: "Full solution (confirm)" },
      },
      confirmL4: "Confirm full solution disclosure (L4 guardrail)",
      l4Warning:
        "Confirm L4 disclosure checkbox above before requesting full code.",
      bridgeBannerTitle: "Live Pull-on-Ask WebSocket Bridge (Phase 3)",
      bridgeBannerBeforeShortcut: "Asking here or pressing",
      bridgeBannerBetween:
        "in VS Code captures a surgical Layer 1 snapshot (±25 lines, LSP diagnostics, 50-line terminal buffer). OpenAI-compatible LLM tutoring + Feynman + Grill Me connect in",
      bridgeBannerPhase4: "Phase 4",
      bridgeBannerAfter: ".",
      senderYou: "You",
      senderYouEditor: "You (VS Code Alt+A)",
      senderTutor: (mode) => `Tutor (${mode})`,
      inputPlaceholderGrill: "Ask about your capstone diff...",
      inputPlaceholderDefault: "Ask a focused debugging question...",
      send: "Send",
      snapshotNoFile: "(no active file)",
      snapshotNoSlice: "no slice",
      snapshotErrors: (count) => `${count} error${count === 1 ? "" : "s"}`,
      snapshotWarnings: (count) =>
        `${count} warning${count === 1 ? "" : "s"}`,
      snapshotTerminalAttached: "terminal log attached",
      editorBridgeReply: (file, diagCount) => {
        const diagSummary =
          diagCount > 0 ? ` and ${diagCount} LSP diagnostic(s)` : "";
        return `[Phase 3 Live Bridge] Received Alt+A prompt with Layer 1 snapshot from ${file ?? "editor"}${diagSummary}. Automated Hint Ladder LLM replies activate in Phase 4.`;
      },
      webOfflineNote: "VS Code is offline (no editor snapshot attached).",
      webPulledSnapshotNote: (file, diagCount) =>
        `Pulled live Layer 1 snapshot (${file ?? "no file"}, ${diagCount} diagnostic(s)).`,
      webFallbackNote: "Snapshot request fell back cleanly.",
      webBridgeReply: (mode, moduleId, unitId, hintLevel, snapshotNote) =>
        `[Phase 3 Live Bridge] Prepared ${mode} request for ${moduleId}/${unitId} at Hint Level L${hintLevel}. ${snapshotNote} OpenAI-compatible AI Orchestrator connects in Phase 4.`,
    },
    assessmentCard: {
      language: (lang) => `Language: ${lang}`,
      selectedLines: (lines) => `Selected line(s): ${lines}`,
      clickBuggyLines: "Click line(s) containing the bug",
      parsonsInstruction:
        "Drag items or use Up / Down buttons to arrange the steps from first to last.",
      moveStepUp: (step) => `Move step ${step} up`,
      moveStepDown: (step) => `Move step ${step} down`,
      fillBlankLabel: "Fill in the blank",
      fillBlankPlaceholder: "Enter exact token, literal, or config value...",
      correct: "Correct",
      incorrect: "Incorrect",
      explanationLabel: "Explanation: ",
    },
    assessmentPage: {
      invalidRoute: "Invalid assessment route.",
      loadFailed: "Failed to load assessment.",
      submitFailed: "Assessment submission failed.",
      answerAllError: "Answer all questions before submitting.",
      loading: "Loading interactive assessment...",
      unavailable: "Assessment unavailable.",
      backTo: (title) => `Back to ${title}`,
      answeredCount: (answered, total) => `${answered} / ${total} answered`,
      pretestLabel: "Diagnostic Pre-test",
      posttestLabel: "Interactive Practical Post-test",
      pretestDesc: (threshold) =>
        `Score ≥ ${threshold}% to automatically mark basic Feynman & Under-the-Hood/Clean-Build units as skipped.`,
      posttestDesc: (threshold) =>
        `Score ≥ ${threshold}% to pass the Post-test (20% module weight).`,
      scoreHeader: (score, passed) =>
        `Score: ${score}% — ${passed ? "Passed" : "Below Threshold"}`,
      correctCount: (correct, total, threshold) =>
        `${correct} of ${total} questions correct (threshold: ${threshold}%).`,
      retake: "Retake",
      returnToModule: "Return to Module",
      skippedBannerPrefix: (threshold) =>
        `Pre-test passed (≥${threshold}%): Basic Feynman & Under-the-Hood/Clean-Build units have been marked`,
      skippedBannerSuffix: "in your progress!",
      readyToGrade: "All questions answered. Ready to grade.",
      remainingQuestions: (count) =>
        `Complete ${count} remaining question(s) to submit.`,
      grading: "Grading...",
      submitPretest: "Submit Pre-test",
      submitPosttest: "Submit Post-test",
    },
    warmupPage: {
      loading: "Selecting spaced-repetition warmup items...",
      loadFailed: "Failed to load warmup items.",
      submitFailed: "Failed to submit warmup.",
      answerAllError:
        "Please answer every warmup question before completing the session.",
      badge: "5-Minute Spaced Repetition Warmup",
      title: "Active Recall & Diagnostics",
      subtitle: (available) =>
        `Pulls up to 3 prioritized items from your Mistake Logs and past Post-test questions (${available} available in pool).`,
      refreshSet: "Refresh Set",
      recordedPrefix: "Warmup recorded:",
      mistakesReviewed: "mistake(s) reviewed",
      questionScore: "Question score:",
      nextSet: "Next Warmup Set",
      empty:
        "No warmup items available yet. Complete a module test or log a mistake to start building your spaced-repetition queue.",
      mistakeRecallBadge: "Mistake Recall",
      reviewedTimes: (count) => `Reviewed ${count}x`,
      symptomPrompt: "Symptom — Can you recall the root cause and fix?",
      rootCause: "Root Cause",
      takeaway: "Takeaway",
      revealButton: "Reveal Root Cause & Takeaway",
      markReviewedCheckbox: "Mark mistake as reviewed in this warmup",
      completeButton: "Complete 5-Min Warmup",
    },
    mistakesPage: {
      loadFailed: "Failed to load mistake logs.",
      saveFailed: "Unable to save mistake log.",
      updateFailed: "Failed to update mistake log.",
      deleteFailed: "Failed to delete mistake log.",
      badge: "Recurring Mistake Logs",
      title: "Engineering Debugging Notebook",
      exportMd: "Export .md",
      logMistake: "Log Mistake",
      moduleIdLabel: "Module ID (kebab-case)",
      domainLabel: "Domain",
      topicTagLabel: "Topic Tag",
      topicTagPlaceholder: "e.g. content-length",
      symptomLabel: "Symptom",
      rootCauseLabel: "Root Cause",
      takeawayLabel: "Takeaway",
      saveEntry: "Save Mistake Entry",
      loading: "Loading mistake logs...",
      empty:
        "No mistake logs recorded yet. Log a debugging takeaway above or let the Phase 4 AI Tutor summarize recurring pitfalls automatically.",
      reviewsCount: (count) => `Reviews: ${count}`,
      markReviewed: "Mark Reviewed",
      deleteAria: (id) => `Delete mistake ${id}`,
    },
    settingsPage: {
      badge: "Account & Interface Settings",
      title: "Settings",
      subtitle:
        "Manage your owner password, theme appearance, language, and active session.",
      passwordSectionTitle: "Change Password",
      passwordSectionDesc:
        "Your new password is stored securely with Scrypt hashing in SQLite and automatically invalidates older sessions on other devices.",
      ownerAccountLabel: "Owner Account",
      currentPasswordLabel: "Current Password",
      currentPasswordPlaceholder: "Enter current password",
      newPasswordLabel: "New Password",
      newPasswordPlaceholder: "At least 8 characters",
      confirmPasswordLabel: "Confirm New Password",
      confirmPasswordPlaceholder: "Re-enter new password",
      minLengthHelper: "Use at least 8 characters that are hard to guess.",
      mismatchError: "New password confirmation does not match.",
      minLengthError: "New password must be at least 8 characters long.",
      wrongCurrentError: "Current password is incorrect.",
      samePasswordError:
        "New password must be different from your current password.",
      updateFailed: "Failed to update password.",
      updateSuccess:
        "Password updated successfully. Your session remains active in this browser.",
      updateButton: "Update Password",
      updatingButton: "Updating...",
      appearanceTitle: "Appearance & Language",
      appearanceDesc:
        "Switch between Light and Dark themes or change the interface language.",
      themeLabel: "Theme Mode",
      languageLabel: "Interface Language",
      sessionTitle: "Session Security",
      sessionDesc:
        "End your current browser session and return to the LearnForge sign-in screen.",
      signOutButton: "Sign Out",
    },
  },
};
