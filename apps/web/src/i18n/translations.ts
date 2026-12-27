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
    navQuestions: string;
    navEditor: string;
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
    modulesOutlineHeading: string;
    modulesOutlineSubtitle: string;
    expandAll: string;
    collapseAll: string;
    manageModules: string;
    openModule: string;
    customBadge: string;
    editedBadge: string;
    prereqHint: (prereqs: string) => string;
    expandModuleAria: (title: string) => string;
    collapseModuleAria: (title: string) => string;
    noModulesInMilestone: string;
    childTypes: Record<
      "pretest" | "feynman" | "lab" | "posttest" | "capstone",
      string
    >;
  };
  skillMap: {
    empty: string;
    instruction: string;
    levelFilterLabel: string;
    allLevels: string;
    highlightedCount: (matched: number, total: number) => string;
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
    manageQuestions: string;
    editModule: string;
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
    evaluating: string;
    minLengthError: string;
    requestFailed: string;
    passedPrefix: string;
    revisePrefix: string;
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
    bridgeBannerHighlight: string;
    bridgeBannerAfter: string;
    senderYou: string;
    senderYouEditor: string;
    senderTutor: (mode: ChatMode) => string;
    inputPlaceholderGrill: string;
    inputPlaceholderFeynman: string;
    inputPlaceholderDefault: string;
    send: string;
    thinking: string;
    newSession: string;
    requestFailed: string;
    toolCallsBadge: (tools: string) => string;
    mistakeLoggedBadge: string;
    diffUsedBadge: string;
    feynmanPassedBadge: string;
    capstoneMasteredBadge: string;
    snapshotNoFile: string;
    snapshotNoSlice: string;
    snapshotErrors: (count: number) => string;
    snapshotWarnings: (count: number) => string;
    snapshotTerminalAttached: string;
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
  customQuestionsPage: {
    badge: string;
    title: string;
    subtitle: string;
    overlayNoteTitle: string;
    overlayNoteBody: string;
    loading: string;
    loadFailed: string;
    noModules: string;
    moduleLabel: string;
    testTypeLabel: string;
    pretestOption: string;
    posttestOption: string;
    openTestButton: string;
    exportMergedButton: string;
    exportCustomButton: string;
    statBaseGit: string;
    statCustomOverlay: string;
    statTotalActive: string;
    tabJsonUpload: string;
    tabManualForm: string;
    dropzoneLabel: string;
    dropzoneHint: string;
    chooseJsonFile: string;
    loadTemplateButton: string;
    jsonEditorLabel: string;
    jsonEditorPlaceholder: string;
    importModeLabel: string;
    modeMerge: string;
    modeMergeDesc: string;
    modeReplace: string;
    modeReplaceDesc: string;
    validationReady: (count: number) => string;
    validationOverrideHint: (count: number) => string;
    validationUpdateHint: (count: number) => string;
    validationMismatchWarning: (
      detectedModule: string | undefined,
      detectedTestType: string | undefined,
    ) => string;
    validationErrorsTitle: string;
    uploadButton: string;
    uploadingButton: string;
    uploadSuccess: (
      imported: number,
      created: number,
      updated: number,
      replaced: number,
    ) => string;
    uploadFailed: string;
    deleteFailed: string;
    deleteSuccess: (questionId: string) => string;
    clearSuccess: (count: number) => string;
    customListHeading: (count: number) => string;
    customListEmpty: string;
    clearAllButton: string;
    confirmClearAll: string;
    badgeCustom: string;
    badgeOverridesGit: string;
    badgeGitReadOnly: string;
    badgeOverriddenByOverlay: string;
    editButton: string;
    copyJsonButton: string;
    deleteButton: string;
    overrideCopyButton: string;
    baseListToggle: (count: number) => string;
    baseListNote: string;
    answerSummaryBug: (lines: string) => string;
    answerSummaryOrder: (count: number) => string;
    answerSummaryConfig: (count: number) => string;
    answerSummaryScenario: (optionId: string) => string;
    formEditingBanner: (questionId: string) => string;
    formCancelEdit: string;
    formQuestionIdLabel: string;
    formQuestionIdPlaceholder: string;
    formKindLabel: string;
    formPromptEnLabel: string;
    formPromptEnPlaceholder: string;
    formPromptIdLabel: string;
    formPromptIdPlaceholder: string;
    formExplanationEnLabel: string;
    formExplanationEnPlaceholder: string;
    formExplanationIdLabel: string;
    formExplanationIdPlaceholder: string;
    formLanguageLabel: string;
    formCodeLabel: string;
    formCodeLinesHint: string;
    formSelectedBugLines: (lines: string) => string;
    formNoBugLines: string;
    formParsonsHint: string;
    formStepPlaceholder: (idx: number) => string;
    formStepIdPlaceholder: string;
    formAddStep: string;
    formTemplateLabel: string;
    formTemplateHint: string;
    formPatternsLabel: string;
    formPatternsHint: string;
    formRegexTestLabel: string;
    formRegexTestPlaceholder: string;
    formRegexMatches: string;
    formRegexNoMatch: string;
    formRegexInvalid: string;
    formOptionsHint: string;
    formOptionPlaceholder: (letter: string) => string;
    formOptionIdPlaceholder: string;
    formAddOption: string;
    formSaveQuestion: string;
    formUpdateQuestion: string;
    formSaving: string;
  };
  curriculumEditor: {
    badge: string;
    title: string;
    subtitle: string;
    tabModules: string;
    tabQuestions: string;
    selectModuleLabel: string;
    uploadModuleButton: string;
    newModuleButton: string;
    exportZipButton: string;
    exportJsonButton: string;
    openModuleButton: string;
    confirmBannerTitle: string;
    confirmBannerUploadDesc: (filename: string) => string;
    confirmBannerNewDesc: string;
    confirmAndSaveButton: string;
    cancelDraftButton: string;
    saveOverlayButton: string;
    savingButton: string;
    resetGitButton: string;
    confirmResetGit: string;
    deleteModuleButton: string;
    confirmDeleteModule: string;
    savedSuccess: (moduleId: string, isNew: boolean) => string;
    resetSuccess: (moduleId: string) => string;
    deletedSuccess: (moduleId: string) => string;
    hiddenGitSuccess: (moduleId: string) => string;
    restoredGitSuccess: (moduleId: string) => string;
    deletedUnitSuccess: (unitId: string) => string;
    duplicateModuleButton: string;
    duplicateUnitAria: string;
    deleteUnitAria: string;
    confirmDeleteUnitAria: string;
    cannotDeleteLastUnitTitle: string;
    modulesCatalogHeading: (count: number) => string;
    searchModulesPlaceholder: string;
    noModulesMatchFilter: string;
    editModuleRowButton: string;
    unitsCountLabel: (count: number) => string;
    hiddenGitModulesHeading: (count: number) => string;
    hiddenGitModulesDesc: string;
    restoreGitModuleButton: string;
    unsavedChangesNotice: string;
    confirmShort: string;
    editQuestionsShortcut: string;
    metadataHeading: string;
    moduleIdLabel: string;
    moduleTitleLabel: string;
    domainLabel: string;
    difficultyLabel: string;
    estimatedHoursLabel: string;
    pretestThresholdLabel: string;
    posttestThresholdLabel: string;
    prerequisitesLabel: string;
    noPrerequisites: string;
    placementHeading: string;
    placementHint: string;
    addPlacementButton: string;
    newMilestoneToggle: string;
    existingMilestoneToggle: string;
    newMilestoneIdPlaceholder: string;
    newMilestoneTitlePlaceholder: string;
    structureHeading: string;
    addLessonButton: string;
    addLabButton: string;
    addCapstoneButton: string;
    selectUnitPrompt: string;
    unitTitleLabel: string;
    feynmanPromptLabel: string;
    markdownWriteTab: string;
    markdownPreviewTab: string;
    lessonMarkdownLabel: string;
    labLevelLabel: string;
    labRuntimeLabel: string;
    starterFilesBadge: (count: number) => string;
    capstoneReadmeLabel: string;
    capstoneCriteriaLabel: string;
    capstoneGrillLabel: string;
    addItemButton: string;
    questionEditorTitle: string;
    addQuestionButton: string;
    importJsonToggle: string;
    resetQuestionsGitButton: string;
    confirmResetQuestionsGit: string;
    activeQuestionsHeading: (count: number) => string;
    hiddenGitNotice: (count: number) => string;
    sourceGit: string;
    sourceEdited: string;
    sourceCustom: string;
    revertGitButton: string;
    hideGitButton: string;
    moveUpAria: string;
    moveDownAria: string;
    englishOnlyHint: string;
    contentLanguageLabel: string;
  };
}

export const translations: Record<Locale, TranslationMessages> = {
  id: {
    common: {
      appName: "LearnForge",
      pageTitle: "LearnForge — Engineering Workbench Pribadi",
      checkingSession: "Memeriksa sesi LearnForge...",
      cancel: "Batal",
      saving: "Menyimpan...",
      backToDashboard: "Kembali ke Dashboard",
      backToSkillMap: "Kembali ke Skill Map",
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
      web: "Web Development",
      network: "Networking",
      ml: "AI / ML",
      short: {
        web: "Web",
        network: "Network",
        ml: "ML",
      },
    },
    difficulties: {
      beginner: "Pemula",
      intermediate: "Menengah",
      advanced: "Lanjutan",
    },
    unitStatuses: {
      notStarted: "belum dimulai",
      in_progress: "sedang berjalan",
      passed: "lulus",
      skipped: "skipped",
      mastered: "mastered",
    },
    skillStates: {
      locked: "Terkunci",
      in_progress: "Sedang Berjalan",
      passed: "Lulus",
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
      feynman_passed: "Feynman Gate Lulus",
      lab_passed: "Lab Lulus",
      posttest_passed: "Post-test Lulus",
      capstone_mastered: "Capstone Mastered",
      warmup_done: "5-Min Warmup Selesai",
    },
    assessmentKinds: {
      spot_the_bug: "Spot the Bug",
      parsons_order: "Parsons Order",
      config_fix: "Config Fix",
      scenario_choice: "Scenario Choice",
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
      navDashboard: "Dashboard",
      navWarmup: "5-Min Warmup",
      navMistakes: "Mistake Log",
      navQuestions: "Upload Soal",
      navEditor: "Curriculum Editor",
      navSettings: "Pengaturan",
      syncedNotice: (paths, modules) =>
        `Tersinkronisasi ${paths} Learning Path, ${modules} modul`,
      syncFailed: "Sinkronisasi kurikulum gagal",
      syncTooltip: "Sinkronkan kurikulum dari CURRICULUM_DIR",
      syncLabel: "Sinkron",
      vscodeConnected: "Terhubung",
      vscodeOffline: "Terputus",
      vscodeConnectedTooltip: (workspacePath) =>
        `VS Code Terhubung${workspacePath ? ` (${workspacePath})` : ""}. Klik untuk memuat ulang.`,
      vscodeOfflineTooltip:
        "Ekstensi VS Code sedang offline. Hubungkan apps/vscode-ext untuk mengaktifkan Pull-on-Ask dan Launch Lab 1-Klik.",
      aiTutor: "AI Tutor",
      lockSession: "Keluar / Kunci sesi",
      lockLabel: "Keluar",
      workbenchBadge: "COMMAND CENTER",
      navigationHeading: "Navigasi",
    },
    dashboard: {
      loadingPaths: "Memuat Learning Path...",
      loadFailed: "Gagal memuat data Dashboard.",
      loadProgressFailed: "Gagal memuat progres Learning Path.",
      pathSwitcher: "Pilih Learning Path",
      startWarmup: "Mulai 5-Min Warmup",
      modulesSummary: (completed, total, percent) =>
        `${completed}/${total} modul • ${percent}%`,
      done: "selesai",
      remaining: "tersisa",
      modulesLeft: "Modul Tersisa",
      feynmanGates: "Feynman Gate",
      labsLeft: "Lab Tersisa",
      posttests: "Post-test",
      capstones: "Capstone",
      milestones: "Milestone",
      modulesCompleted: (completed, total) =>
        `${completed}/${total} modul selesai`,
      tabSkillMap: "Skill Map Interaktif",
      tabCompletedInventory: "Completed Inventory",
      modulesOutlineHeading: "Daftar Modul",
      modulesOutlineSubtitle:
        "Klik modul untuk membuka halaman belajar, atau buka panah untuk langsung melompat ke materi, lab, tes, dan capstone.",
      expandAll: "Buka Semua",
      collapseAll: "Tutup Semua",
      manageModules: "Upload / Edit Modul",
      openModule: "Buka",
      customBadge: "Custom",
      editedBadge: "Diedit",
      prereqHint: (prereqs) => `Prasyarat: ${prereqs} (tetap bisa pratinjau)`,
      expandModuleAria: (title) => `Tampilkan turunan modul ${title}`,
      collapseModuleAria: (title) => `Sembunyikan turunan modul ${title}`,
      noModulesInMilestone: "Belum ada modul pada milestone ini.",
      childTypes: {
        pretest: "Pre-test",
        feynman: "Teori",
        lab: "Lab",
        posttest: "Post-test",
        capstone: "Capstone",
      },
    },
    skillMap: {
      empty: "Tidak ada modul yang ditemukan pada jalur pembelajaran ini.",
      instruction:
        "Klik simpul modul untuk membuka pelajaran, praktik, dan asesmen.",
      levelFilterLabel: "Level Modul",
      allLevels: "Semua",
      highlightedCount: (matched, total) =>
        `Menyoroti ${matched} dari ${total} modul`,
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
        "10% Feynman • 40% Labs • 20% Post-test • 30% Capstone",
      pretestTitle: "Diagnostic Pre-test",
      bestScore: (score) => `Terbaik: ${score}%`,
      pretestDescPrefix: "Raih skor",
      pretestDescMid:
        "untuk menandai otomatis unit dasar Feynman & Under the Hood / Clean Build sebagai",
      pretestDescSuffix: ".",
      retakePretest: "Ulangi Pre-test",
      startPretest: "Mulai Pre-test",
      theoryHeading: "Teori & Mekanisme Visual",
      labsHeading: "Hands-On Labs (VS Code Workspace)",
      runtimePrefix: "runtime:",
      commitPrefix: "commit",
      askTutor: "Tanya Tutor",
      posttestTitle: "Interactive Post-test (bobot 20%)",
      posttestDescPrefix:
        "Asesmen terapan tanpa Web IDE (Spot the Bug, Parsons Order, Config Fix, Scenario Choice). Ambang lulus:",
      posttestDescSuffix: ".",
      retakePosttest: "Ulangi Post-test",
      startPosttest: "Mulai Post-test",
      manageQuestions: "Edit Soal",
      editModule: "Edit Modul",
      capstoneDescPrefix:
        "Bobot modul 30% • Lulus CI GitHub Actions membuka review diff AI Grill Me untuk mencapai status",
      capstoneDescSuffix: ".",
      openGrillMe: "Buka Mode Grill Me",
      rubricHeading: "Rubric Kriteria Kelulusan",
    },
    mermaid: {
      title: "Mermaid Architecture Diagram",
      showSource: "Sumber",
      hideSource: "Sembunyikan Sumber",
      renderFailed: (error) => `Gagal merender diagram: ${error}`,
      rendering: "Merender diagram Mermaid...",
      defaultError: "Tidak dapat merender diagram Mermaid.",
    },
    stepThrough: {
      invalidTitle: "Blok Step-Through Tidak Valid",
      stepCounter: (current, total) => `Langkah ${current} / ${total}`,
      runtimeState: "Runtime State",
      reset: "Reset",
      prev: "Sebelumnya",
      next: "Berikutnya",
    },
    feynman: {
      title: "Feynman Gate",
      skippedBadge: "Skipped via Pre-test",
      passedBadge: "Gate Lulus",
      awaitingBadge: "Menunggu Penjelasan (bobot 10%)",
      placeholder:
        "Jelaskan mekanisme sebab-akibatnya dalam 2–3 kalimat dengan bahasa Anda sendiri...",
      charsAutoSaved: (count) =>
        `${count} karakter • draf tersimpan otomatis secara lokal`,
      openInTutor: "Buka di Panel Tutor",
      checkExplanation: "Periksa Penjelasan",
      evaluating: "Mengevaluasi...",
      minLengthError:
        "Tulis minimal 2–3 kalimat yang jelas untuk menjelaskan mekanisme sebab-akibatnya sebelum mengirim.",
      requestFailed: "Gagal mengevaluasi penjelasan Feynman.",
      passedPrefix: "Feynman Gate Lulus: ",
      revisePrefix: "Perlu Diperjelas: ",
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
      drawerAria: "Panel AI Tutor",
      title: "LearnForge AI Tutor",
      generalContext: "Konteks Workbench Umum",
      closeAria: "Tutup panel AI Tutor",
      statusConnected: "VS Code Terhubung — Pull-on-Ask aktif",
      statusOffline: "VS Code Terputus — Snapshot editor tidak tersedia",
      shortcutReady: "Alt+A siap",
      modes: {
        tutor: {
          label: "AI Tutor",
          subtitle: "Pull-on-Ask + Hint Ladder (L1–L4)",
        },
        feynman: {
          label: "Feynman",
          subtitle: "Cek konsep sebelum lab",
        },
        grill_me: {
          label: "Grill Me",
          subtitle: "Review arsitektur diff Capstone",
        },
      },
      hintLadder: "Hint Ladder",
      hintLevels: {
        1: { label: "L1", desc: "Arah konsep" },
        2: { label: "L2", desc: "Baris / konflik logika" },
        3: { label: "L3", desc: "Pola serupa / pseudocode" },
        4: { label: "L4", desc: "Full solution (konfirmasi)" },
      },
      confirmL4: "Konfirmasi pembukaan full solution (guardrail L4)",
      l4Warning:
        "Centang konfirmasi pembukaan L4 di atas sebelum meminta kode lengkap.",
      bridgeBannerTitle: "AI Orchestrator Aktif (Pull-on-Ask + Hint Ladder)",
      bridgeBannerBeforeShortcut: "Bertanya di sini atau menekan",
      bridgeBannerBetween:
        "di VS Code akan mengambil Layer 1 snapshot (±25 baris, LSP diagnostics, 50-line terminal buffer) dan memanggil",
      bridgeBannerHighlight: "AI Tutor / Feynman / Grill Me",
      bridgeBannerAfter: " secara langsung melalui /api/chat.",
      senderYou: "Anda",
      senderYouEditor: "Anda (VS Code Alt+A)",
      senderTutor: (mode) => `Tutor (${mode})`,
      inputPlaceholderGrill: "Jawab pertanyaan arsitektur diff Capstone Anda...",
      inputPlaceholderFeynman: "Jelaskan mekanisme sebab-akibat dalam 2–3 kalimat...",
      inputPlaceholderDefault: "Ajukan pertanyaan debugging yang terfokus...",
      send: "Kirim",
      thinking: "Menganalisis...",
      newSession: "Sesi Baru",
      requestFailed: "Permintaan ke AI Tutor gagal.",
      toolCallsBadge: (tools) => `Layer 2 Tools: ${tools}`,
      mistakeLoggedBadge: "Tercatat di Mistake Log",
      diffUsedBadge: "GitHub Diff Terlampir",
      feynmanPassedBadge: "Feynman Gate Lulus",
      capstoneMasteredBadge: "Capstone Mastered",
      snapshotNoFile: "(tidak ada file aktif)",
      snapshotNoSlice: "tanpa slice",
      snapshotErrors: (count) => `${count} error`,
      snapshotWarnings: (count) => `${count} warning`,
      snapshotTerminalAttached: "terminal log terlampir",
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
      pretestLabel: "Diagnostic Pre-test",
      posttestLabel: "Interactive Post-test",
      pretestDesc: (threshold) =>
        `Raih skor ≥ ${threshold}% untuk menandai otomatis unit dasar Feynman & Under the Hood / Clean Build sebagai skipped.`,
      posttestDesc: (threshold) =>
        `Raih skor ≥ ${threshold}% untuk lulus Post-test (bobot modul 20%).`,
      scoreHeader: (score, passed) =>
        `Skor: ${score}% — ${passed ? "Lulus" : "Di Bawah Ambang Batas"}`,
      correctCount: (correct, total, threshold) =>
        `${correct} dari ${total} pertanyaan benar (ambang lulus: ${threshold}%).`,
      retake: "Ulangi",
      returnToModule: "Kembali ke Modul",
      skippedBannerPrefix: (threshold) =>
        `Pre-test lulus (≥${threshold}%): Unit dasar Feynman & Under the Hood / Clean Build telah ditandai`,
      skippedBannerSuffix: "pada progres Anda!",
      readyToGrade: "Seluruh pertanyaan sudah terjawab. Siap dinilai.",
      remainingQuestions: (count) =>
        `Selesaikan ${count} pertanyaan lagi untuk mengirim.`,
      grading: "Menilai...",
      submitPretest: "Kirim Pre-test",
      submitPosttest: "Kirim Post-test",
    },
    warmupPage: {
      loading: "Memilih item 5-Min Warmup (spaced repetition)...",
      loadFailed: "Gagal memuat item warmup.",
      submitFailed: "Gagal menyimpan sesi warmup.",
      answerAllError:
        "Harap jawab seluruh pertanyaan warmup sebelum menyelesaikan sesi.",
      badge: "5-Min Spaced Repetition Warmup",
      title: "Active Recall & Diagnostics",
      subtitle: (available) =>
        `Mengambil hingga 3 item prioritas dari Mistake Log dan soal Post-test sebelumnya (${available} tersedia di pool).`,
      refreshSet: "Muat Set Baru",
      recordedPrefix: "Warmup tercatat:",
      mistakesReviewed: "kesalahan ditinjau",
      questionScore: "Skor pertanyaan:",
      nextSet: "Set Warmup Berikutnya",
      empty:
        "Belum ada item warmup tersedia. Selesaikan tes modul atau catat Mistake Log terlebih dahulu untuk membangun antrean spaced repetition Anda.",
      mistakeRecallBadge: "Mistake Recall",
      reviewedTimes: (count) => `Ditinjau ${count}x`,
      symptomPrompt:
        "Gejala — Bisakah Anda mengingat root cause dan solusinya?",
      rootCause: "Root Cause",
      takeaway: "Takeaway",
      revealButton: "Tampilkan Root Cause & Takeaway",
      markReviewedCheckbox:
        "Tandai kesalahan sudah ditinjau pada warmup ini",
      completeButton: "Selesaikan 5-Min Warmup",
    },
    mistakesPage: {
      loadFailed: "Gagal memuat Mistake Log.",
      saveFailed: "Tidak dapat menyimpan Mistake Log.",
      updateFailed: "Gagal memperbarui Mistake Log.",
      deleteFailed: "Gagal menghapus Mistake Log.",
      badge: "Recurring Mistake Log",
      title: "Engineering Debugging Notebook",
      exportMd: "Export .md",
      logMistake: "Catat Mistake",
      moduleIdLabel: "Module ID (kebab-case)",
      domainLabel: "Domain",
      topicTagLabel: "Topic Tag",
      topicTagPlaceholder: "mis. content-length",
      symptomLabel: "Gejala",
      rootCauseLabel: "Root Cause",
      takeawayLabel: "Takeaway",
      saveEntry: "Simpan Mistake Log",
      loading: "Memuat Mistake Log...",
      empty:
        "Belum ada Mistake Log yang terekam. Catat takeaway debugging di atas atau biarkan AI Tutor merangkum pola kesalahan berulang secara otomatis.",
      reviewsCount: (count) => `Tinjauan: ${count}`,
      markReviewed: "Tandai Ditinjau",
      deleteAria: (id) => `Hapus Mistake Log ${id}`,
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
    customQuestionsPage: {
      badge: "Overlay Terpisah • Git Read-Only",
      title: "Upload & Kelola Soal Manual",
      subtitle:
        "Tambahkan soal Pre-test atau Post-test secara manual lewat file JSON atau form interaktif tanpa mengubah file Git di CURRICULUM_DIR.",
      overlayNoteTitle: "Cara Kerja Overlay Terpisah (Aman untuk git pull)",
      overlayNoteBody:
        "File Git di CURRICULUM_DIR tetap read-only. Soal yang Anda unggah disimpan di tabel SQLite custom_questions dan otomatis di-merge saat CurriculumLoader membaca modul. Gunakan tombol Export JSON kapan saja untuk menyimpan atau commit manual ke Git.",
      loading: "Memuat daftar modul & soal overlay...",
      loadFailed: "Gagal memuat data soal overlay.",
      noModules: "Belum ada modul kurikulum yang dimuat.",
      moduleLabel: "Modul Target",
      testTypeLabel: "Jenis Asesmen",
      pretestOption: "Pre-test Diagnostik",
      posttestOption: "Post-test Praktik",
      openTestButton: "Buka Halaman Tes",
      exportMergedButton: "Export JSON (Gabungan)",
      exportCustomButton: "Export JSON (Custom Saja)",
      statBaseGit: "Soal Git (Read-Only)",
      statCustomOverlay: "Soal Overlay Custom",
      statTotalActive: "Total Aktif Saat Tes",
      tabJsonUpload: "Upload / Tempel JSON",
      tabManualForm: "Form Input Manual",
      dropzoneLabel: "Tarik & lepas file .json di sini atau pilih file",
      dropzoneHint:
        "Mendukung format file AssessmentFile penuh, objek { questions: [...] }, array soal [...], atau 1 objek soal.",
      chooseJsonFile: "Pilih File .json",
      loadTemplateButton: "Muat Template 4 Jenis Soal",
      jsonEditorLabel: "Payload JSON Soal",
      jsonEditorPlaceholder:
        'Tempel JSON soal di sini atau klik "Muat Template 4 Jenis Soal"...',
      importModeLabel: "Mode Penyimpanan Overlay",
      modeMerge: "Gabung / Upsert",
      modeMergeDesc:
        "Tambahkan soal baru dan perbarui soal custom dengan ID yang sama.",
      modeReplace: "Ganti Semua Custom",
      modeReplaceDesc:
        "Hapus seluruh overlay custom lama untuk modul & tes ini lalu ganti dengan batch ini (soal Git tidak tersentuh).",
      validationReady: (count) => `${count} soal valid dan siap diunggah`,
      validationOverrideHint: (count) =>
        `${count} ID akan menimpa (override) soal bawaan Git saat di-merge`,
      validationUpdateHint: (count) =>
        `${count} ID akan memperbarui soal custom yang sudah ada`,
      validationMismatchWarning: (detectedModule, detectedTestType) =>
        `Catatan: JSON mencantumkan ${[
          detectedModule ? `module_id="${detectedModule}"` : null,
          detectedTestType ? `test_type="${detectedTestType}"` : null,
        ]
          .filter(Boolean)
          .join(" & ")}, namun akan diunggah ke target yang dipilih di atas.`,
      validationErrorsTitle: "Validasi Skema Soal Gagal",
      uploadButton: "Upload ke Overlay SQLite",
      uploadingButton: "Mengunggah...",
      uploadSuccess: (imported, created, updated, replaced) =>
        `Berhasil mengunggah ${imported} soal (${created} baru, ${updated} diperbarui${
          replaced > 0 ? `, ${replaced} lama diganti` : ""
        }). CurriculumLoader telah diperbarui.`,
      uploadFailed: "Gagal mengunggah soal manual.",
      deleteFailed: "Gagal menghapus soal custom.",
      deleteSuccess: (questionId) =>
        `Soal overlay "${questionId}" telah dihapus.`,
      clearSuccess: (count) =>
        `${count} soal custom berhasil dibersihkan. Soal bawaan Git tetap utuh.`,
      customListHeading: (count) => `Soal Overlay Custom (${count})`,
      customListEmpty:
        "Belum ada soal custom untuk modul dan jenis tes ini. Unggah file JSON atau isi Form Input Manual di atas.",
      clearAllButton: "Hapus Semua Custom",
      confirmClearAll: "Klik lagi untuk konfirmasi hapus semua",
      badgeCustom: "Custom Overlay",
      badgeOverridesGit: "Override Soal Git",
      badgeGitReadOnly: "Git (Read-Only)",
      badgeOverriddenByOverlay: "Ditindih oleh Overlay",
      editButton: "Edit",
      copyJsonButton: "Salin JSON",
      deleteButton: "Hapus",
      overrideCopyButton: "Buat Override",
      baseListToggle: (count) => `Lihat Soal Bawaan Git — Read-Only (${count})`,
      baseListNote:
        "Soal di bawah berasal dari file Git di CURRICULUM_DIR dan tidak pernah dimodifikasi di disk. Klik 'Buat Override' jika ingin menimpa soal tertentu lewat overlay SQLite.",
      answerSummaryBug: (lines) => `Baris bug: ${lines}`,
      answerSummaryOrder: (count) => `${count} langkah berurutan`,
      answerSummaryConfig: (count) => `${count} pola regex diterima`,
      answerSummaryScenario: (optionId) => `Jawaban benar: ${optionId}`,
      formEditingBanner: (questionId) =>
        `Sedang mengedit / menimpa soal dengan ID: ${questionId}`,
      formCancelEdit: "Batal Edit",
      formQuestionIdLabel: "ID Soal (unik)",
      formQuestionIdPlaceholder: "mis. custom-q1-http-timeout",
      formKindLabel: "Tipe Soal Interaktif",
      formPromptEnLabel: "Pertanyaan (EN / Utama)",
      formPromptEnPlaceholder: "Tulis instruksi atau skenario soal...",
      formPromptIdLabel: "Pertanyaan (ID — Opsional)",
      formPromptIdPlaceholder:
        "Versi Bahasa Indonesia (opsional, dipakai saat antarmuka berbahasa Indonesia)",
      formExplanationEnLabel: "Penjelasan Jawaban (EN / Utama)",
      formExplanationEnPlaceholder:
        "Jelaskan akar masalah / alasan jawaban yang benar...",
      formExplanationIdLabel: "Penjelasan Jawaban (ID — Opsional)",
      formExplanationIdPlaceholder: "Penjelasan Bahasa Indonesia (opsional)",
      formLanguageLabel: "Bahasa Kode",
      formCodeLabel: "Potongan Kode",
      formCodeLinesHint:
        "Klik baris pada pratinjau di bawah untuk menandai baris yang mengandung bug:",
      formSelectedBugLines: (lines) => `Baris bug terpilih: ${lines}`,
      formNoBugLines: "Belum ada baris bug yang dipilih (minimal 1 baris).",
      formParsonsHint:
        "Susun langkah dalam URUTAN YANG BENAR (aplikasi akan mengacak otomatis saat tes).",
      formStepPlaceholder: (idx) => `Langkah ${idx} (EN / Utama)`,
      formStepIdPlaceholder: "Terjemahan ID (opsional)",
      formAddStep: "Tambah Langkah",
      formTemplateLabel: "Template Konfigurasi / Kode dengan ____",
      formTemplateHint:
        "Gunakan ____ (minimal 3 underscore) untuk menandai bagian yang harus diisi.",
      formPatternsLabel: "Pola Regex Jawaban Diterima (1 pola per baris)",
      formPatternsHint:
        "Contoh: ^WAL$ atau ^['\"]\\\\r\\\\n\\\\r\\\\n['\"]$. Harus berupa regular expression JavaScript yang valid.",
      formRegexTestLabel: "Uji Jawaban terhadap Pola Regex (Opsional)",
      formRegexTestPlaceholder: "Ketik contoh jawaban untuk mengecek kecocokan...",
      formRegexMatches: "Cocok dengan minimal 1 pola regex!",
      formRegexNoMatch: "Belum cocok dengan pola regex di atas.",
      formRegexInvalid: "Terdapat pola regex yang tidak valid.",
      formOptionsHint:
        "Tambahkan minimal 2 pilihan dan pilih radio button untuk jawaban yang benar.",
      formOptionPlaceholder: (letter) => `Pilihan ${letter} (EN / Utama)`,
      formOptionIdPlaceholder: "Terjemahan ID (opsional)",
      formAddOption: "Tambah Pilihan",
      formSaveQuestion: "Simpan Soal ke Overlay",
      formUpdateQuestion: "Perbarui Soal di Overlay",
      formSaving: "Menyimpan...",
    },
    curriculumEditor: {
      badge: "SQLite Overlay • Git Read-Only",
      title: "Curriculum Editor",
      subtitle:
        "Upload modul baru dengan layar konfirmasi, ubah susunan materi/modul, atau edit soal tes secara sederhana tanpa merusak file Git.",
      tabModules: "Modul & Materi",
      tabQuestions: "Question Editor",
      selectModuleLabel: "Pilih Modul untuk Diedit",
      uploadModuleButton: "Upload Modul (.zip / .json)",
      newModuleButton: "Buat Modul Baru",
      exportZipButton: "Export .zip",
      exportJsonButton: "Export .json",
      openModuleButton: "Buka Modul",
      confirmBannerTitle: "Konfirmasi Modul Sebelum Disimpan",
      confirmBannerUploadDesc: (filename) =>
        `File "${filename}" berhasil diparsing. Periksa metadata, penempatan Path/Milestone, dan susunan materi di bawah lalu klik Konfirmasi & Simpan.`,
      confirmBannerNewDesc:
        "Lengkapi metadata, penempatan Path/Milestone, dan susunan materi modul baru lalu klik Konfirmasi & Simpan.",
      confirmAndSaveButton: "Konfirmasi & Simpan Modul",
      cancelDraftButton: "Batal",
      saveOverlayButton: "Simpan Perubahan (Overlay)",
      savingButton: "Menyimpan...",
      resetGitButton: "Reset ke Versi Git",
      confirmResetGit: "Klik lagi untuk konfirmasi Reset ke Git",
      deleteModuleButton: "Hapus Modul",
      confirmDeleteModule: "Klik lagi untuk konfirmasi Hapus Modul",
      savedSuccess: (moduleId, isNew) =>
        isNew
          ? `Modul "${moduleId}" berhasil dikonfirmasi & disimpan ke SQLite Overlay.`
          : `Perubahan modul "${moduleId}" berhasil disimpan ke SQLite Overlay.`,
      resetSuccess: (moduleId) =>
        `Modul "${moduleId}" berhasil dikembalikan ke versi asli Git.`,
      deletedSuccess: (moduleId) =>
        `Modul custom "${moduleId}" berhasil dihapus dari SQLite Overlay.`,
      hiddenGitSuccess: (moduleId) =>
        `Modul Git "${moduleId}" berhasil dihapus dari kurikulum aktif (file Git tetap aman dan dapat dipulihkan kapan saja).`,
      restoredGitSuccess: (moduleId) =>
        `Modul Git "${moduleId}" berhasil dipulihkan kembali ke kurikulum aktif.`,
      deletedUnitSuccess: (unitId) =>
        `Materi/unit "${unitId}" berhasil dihapus dan disimpan ke SQLite Overlay.`,
      duplicateModuleButton: "Duplikat",
      duplicateUnitAria: "Duplikat materi/unit",
      deleteUnitAria: "Hapus materi/unit",
      confirmDeleteUnitAria: "Klik lagi untuk konfirmasi hapus materi/unit",
      cannotDeleteLastUnitTitle: "Minimal harus ada 1 unit dalam sebuah modul.",
      modulesCatalogHeading: (count) => `Daftar Modul Aktif (${count})`,
      searchModulesPlaceholder: "Cari modul berdasarkan judul, ID, atau domain...",
      noModulesMatchFilter: "Tidak ada modul yang cocok dengan pencarian.",
      editModuleRowButton: "Edit",
      unitsCountLabel: (count) => `${count} unit`,
      hiddenGitModulesHeading: (count) =>
        `Modul Git yang Dihapus (${count})`,
      hiddenGitModulesDesc:
        "Modul bawaan Git berikut disembunyikan di SQLite Overlay (file Git di CURRICULUM_DIR tidak tersentuh). Klik Pulihkan untuk menampilkannya lagi.",
      restoreGitModuleButton: "Pulihkan",
      unsavedChangesNotice: "Ada perubahan belum disimpan pada modul ini.",
      confirmShort: "Yakin?",
      editQuestionsShortcut: "Lanjut ke Question Editor",
      metadataHeading: "Metadata & Penempatan Modul",
      moduleIdLabel: "Module ID (kebab-case)",
      moduleTitleLabel: "Nama Modul (English)",
      domainLabel: "Domain",
      difficultyLabel: "Tingkat Kesulitan",
      estimatedHoursLabel: "Estimasi Jam",
      pretestThresholdLabel: "Ambang Skip Pre-test (%)",
      posttestThresholdLabel: "Ambang Lulus Post-test (%)",
      prerequisitesLabel: "Prasyarat Modul",
      noPrerequisites: "Tidak ada prasyarat lain.",
      placementHeading: "Penempatan Learning Path & Milestone",
      placementHint:
        "Tentukan di Learning Path dan Milestone mana modul ini ditampilkan pada Dashboard.",
      addPlacementButton: "Tambah Penempatan",
      newMilestoneToggle: "+ Milestone Baru",
      existingMilestoneToggle: "Pilih Milestone Ada",
      newMilestoneIdPlaceholder: "id-milestone-baru",
      newMilestoneTitlePlaceholder: "Milestone Name (English)",
      structureHeading: "Susunan Modul & Materi",
      addLessonButton: "+ Materi",
      addLabButton: "+ Lab",
      addCapstoneButton: "+ Capstone",
      selectUnitPrompt: "Pilih salah satu unit di sisi kiri untuk mengedit isinya.",
      unitTitleLabel: "Nama Unit / Materi (English)",
      feynmanPromptLabel: "Pertanyaan Feynman Gate",
      markdownWriteTab: "Tulis Markdown",
      markdownPreviewTab: "Pratinjau",
      lessonMarkdownLabel: "Isi Materi (Markdown / LaTeX Math / Mermaid / Step-Through)",
      labLevelLabel: "Level Lab",
      labRuntimeLabel: "Lab Runtime",
      starterFilesBadge: (count) => `${count} file starter tersedia`,
      capstoneReadmeLabel: "Capstone README (Markdown)",
      capstoneCriteriaLabel: "Kriteria Kelulusan Rubric",
      capstoneGrillLabel: "Pertanyaan Grill Me",
      addItemButton: "Tambah Baris",
      questionEditorTitle: "Daftar Soal Aktif",
      addQuestionButton: "Tambah Soal",
      importJsonToggle: "Import JSON",
      resetQuestionsGitButton: "Reset ke Bawaan Git",
      confirmResetQuestionsGit: "Klik lagi untuk Reset Soal Git",
      activeQuestionsHeading: (count) => `Soal Aktif (${count})`,
      hiddenGitNotice: (count) =>
        `${count} soal bawaan Git sedang disembunyikan di overlay. Klik "Reset ke Bawaan Git" untuk mengembalikan semuanya.`,
      sourceGit: "Git",
      sourceEdited: "Diedit",
      sourceCustom: "Custom",
      revertGitButton: "Kembalikan Git",
      hideGitButton: "Hapus",
      moveUpAria: "Geser ke atas",
      moveDownAria: "Geser ke bawah",
      englishOnlyHint:
        "Konten materi & soal mengikuti bahasa aplikasi (default: Bahasa Indonesia). Nama modul, materi, unit, dan istilah teknis tetap berbahasa Inggris.",
      contentLanguageLabel: "Bahasa Konten",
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
      beginner: "Beginner",
      intermediate: "Intermediate",
      advanced: "Advanced",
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
      navQuestions: "Upload Questions",
      navEditor: "Curriculum Editor",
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
      modulesOutlineHeading: "Modules & Curriculum Outline",
      modulesOutlineSubtitle:
        "Click any module to open it, or expand to jump straight to lessons, labs, tests, and capstone.",
      expandAll: "Expand All",
      collapseAll: "Collapse All",
      manageModules: "Upload / Edit Module",
      openModule: "Open",
      customBadge: "Custom",
      editedBadge: "Edited",
      prereqHint: (prereqs) => `Requires: ${prereqs} (preview available)`,
      expandModuleAria: (title) => `Expand units for ${title}`,
      collapseModuleAria: (title) => `Collapse units for ${title}`,
      noModulesInMilestone: "No modules assigned to this milestone yet.",
      childTypes: {
        pretest: "Pre-test",
        feynman: "Lesson",
        lab: "Lab",
        posttest: "Post-test",
        capstone: "Capstone",
      },
    },
    skillMap: {
      empty: "No modules found in this learning path.",
      instruction:
        "Click any module node to inspect lessons, labs, and assessments.",
      levelFilterLabel: "Module Level",
      allLevels: "All",
      highlightedCount: (matched, total) =>
        `Highlighting ${matched} of ${total} modules`,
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
      manageQuestions: "Edit Questions",
      editModule: "Edit Module",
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
      evaluating: "Evaluating...",
      minLengthError:
        "Write at least 2–3 clear sentences explaining the underlying causal mechanism before submitting.",
      requestFailed: "Failed to evaluate Feynman explanation.",
      passedPrefix: "Feynman Gate Passed: ",
      revisePrefix: "Needs Clarification: ",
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
      bridgeBannerTitle: "Live AI Orchestrator (Pull-on-Ask + Hint Ladder)",
      bridgeBannerBeforeShortcut: "Asking here or pressing",
      bridgeBannerBetween:
        "in VS Code pulls a surgical Layer 1 snapshot (±25 lines, LSP diagnostics, 50-line terminal buffer) and runs",
      bridgeBannerHighlight: "AI Tutor / Feynman / Grill Me",
      bridgeBannerAfter: " directly through /api/chat.",
      senderYou: "You",
      senderYouEditor: "You (VS Code Alt+A)",
      senderTutor: (mode) => `Tutor (${mode})`,
      inputPlaceholderGrill: "Answer the capstone diff architecture question...",
      inputPlaceholderFeynman: "Explain the causal mechanism in 2–3 sentences...",
      inputPlaceholderDefault: "Ask a focused debugging question...",
      send: "Send",
      thinking: "Analyzing...",
      newSession: "New Session",
      requestFailed: "AI Tutor request failed.",
      toolCallsBadge: (tools) => `Layer 2 tools: ${tools}`,
      mistakeLoggedBadge: "Saved to Mistake Log",
      diffUsedBadge: "GitHub diff attached",
      feynmanPassedBadge: "Feynman Gate Passed",
      capstoneMasteredBadge: "Capstone Mastered",
      snapshotNoFile: "(no active file)",
      snapshotNoSlice: "no slice",
      snapshotErrors: (count) => `${count} error${count === 1 ? "" : "s"}`,
      snapshotWarnings: (count) =>
        `${count} warning${count === 1 ? "" : "s"}`,
      snapshotTerminalAttached: "terminal log attached",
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
    customQuestionsPage: {
      badge: "Separate Overlay • Read-Only Git",
      title: "Upload & Manage Manual Questions",
      subtitle:
        "Add Pre-test or Post-test questions manually via JSON upload or interactive form without touching Git files in CURRICULUM_DIR.",
      overlayNoteTitle: "How Separate Overlay Works (100% git pull Safe)",
      overlayNoteBody:
        "Git files in CURRICULUM_DIR stay strictly read-only. Uploaded questions are stored in the SQLite custom_questions table and merged automatically when CurriculumLoader loads modules. Export JSON anytime to back up or commit manually to Git.",
      loading: "Loading modules & question overlays...",
      loadFailed: "Failed to load custom question overlay data.",
      noModules: "No curriculum modules loaded yet.",
      moduleLabel: "Target Module",
      testTypeLabel: "Assessment Type",
      pretestOption: "Diagnostic Pre-test",
      posttestOption: "Practical Post-test",
      openTestButton: "Open Test Page",
      exportMergedButton: "Export JSON (Merged)",
      exportCustomButton: "Export JSON (Custom Only)",
      statBaseGit: "Git Base (Read-Only)",
      statCustomOverlay: "Custom Overlay",
      statTotalActive: "Total Active in Test",
      tabJsonUpload: "Upload / Paste JSON",
      tabManualForm: "Manual Form",
      dropzoneLabel: "Drag & drop a .json file here or choose a file",
      dropzoneHint:
        "Supports full AssessmentFile JSON, { questions: [...] }, question array [...], or a single question object.",
      chooseJsonFile: "Choose .json File",
      loadTemplateButton: "Load 4-Kind Example Template",
      jsonEditorLabel: "Question JSON Payload",
      jsonEditorPlaceholder:
        'Paste question JSON here or click "Load 4-Kind Example Template"...',
      importModeLabel: "Overlay Storage Mode",
      modeMerge: "Merge / Upsert",
      modeMergeDesc:
        "Add new questions and update existing custom questions with matching IDs.",
      modeReplace: "Replace All Custom",
      modeReplaceDesc:
        "Clear existing custom overlay questions for this module & test, then save this batch (Git questions stay untouched).",
      validationReady: (count) =>
        `${count} valid question${count === 1 ? "" : "s"} ready to upload`,
      validationOverrideHint: (count) =>
        `${count} ID(s) will override Git base question(s) on merge`,
      validationUpdateHint: (count) =>
        `${count} ID(s) will update existing custom question(s)`,
      validationMismatchWarning: (detectedModule, detectedTestType) =>
        `Note: JSON specifies ${[
          detectedModule ? `module_id="${detectedModule}"` : null,
          detectedTestType ? `test_type="${detectedTestType}"` : null,
        ]
          .filter(Boolean)
          .join(" & ")}, but will be imported into the selected target above.`,
      validationErrorsTitle: "Question Schema Validation Failed",
      uploadButton: "Upload to SQLite Overlay",
      uploadingButton: "Uploading...",
      uploadSuccess: (imported, created, updated, replaced) =>
        `Uploaded ${imported} question(s) (${created} created, ${updated} updated${
          replaced > 0 ? `, ${replaced} replaced` : ""
        }). CurriculumLoader reloaded.`,
      uploadFailed: "Failed to upload manual questions.",
      deleteFailed: "Failed to delete custom question.",
      deleteSuccess: (questionId) =>
        `Deleted custom overlay question "${questionId}".`,
      clearSuccess: (count) =>
        `Cleared ${count} custom question(s). Git base questions remain untouched.`,
      customListHeading: (count) => `Custom Overlay Questions (${count})`,
      customListEmpty:
        "No custom questions uploaded for this module and test type yet. Upload a JSON file or use the Manual Form above.",
      clearAllButton: "Clear All Custom",
      confirmClearAll: "Click again to confirm clearing all",
      badgeCustom: "Custom Overlay",
      badgeOverridesGit: "Overrides Git",
      badgeGitReadOnly: "Git (Read-Only)",
      badgeOverriddenByOverlay: "Overridden by Overlay",
      editButton: "Edit",
      copyJsonButton: "Copy JSON",
      deleteButton: "Delete",
      overrideCopyButton: "Create Override",
      baseListToggle: (count) => `View Git Base Questions — Read-Only (${count})`,
      baseListNote:
        "These questions come from Git files in CURRICULUM_DIR and are never mutated on disk. Click 'Create Override' to customize one safely via the SQLite overlay.",
      answerSummaryBug: (lines) => `Buggy line(s): ${lines}`,
      answerSummaryOrder: (count) => `${count} ordered steps`,
      answerSummaryConfig: (count) => `${count} accepted regex pattern(s)`,
      answerSummaryScenario: (optionId) => `Correct option: ${optionId}`,
      formEditingBanner: (questionId) =>
        `Editing / overriding question ID: ${questionId}`,
      formCancelEdit: "Cancel Edit",
      formQuestionIdLabel: "Question ID (unique)",
      formQuestionIdPlaceholder: "e.g. custom-q1-http-timeout",
      formKindLabel: "Interactive Question Kind",
      formPromptEnLabel: "Prompt (EN / Primary)",
      formPromptEnPlaceholder: "Write the problem prompt or scenario...",
      formPromptIdLabel: "Prompt (Indonesian — Optional)",
      formPromptIdPlaceholder:
        "Indonesian translation (optional, shown when UI language is Indonesian)",
      formExplanationEnLabel: "Explanation (EN / Primary)",
      formExplanationEnPlaceholder:
        "Explain the root cause / why this answer is correct...",
      formExplanationIdLabel: "Explanation (Indonesian — Optional)",
      formExplanationIdPlaceholder: "Indonesian explanation (optional)",
      formLanguageLabel: "Code Language",
      formCodeLabel: "Code Snippet",
      formCodeLinesHint:
        "Click lines in the preview below to mark the buggy line(s):",
      formSelectedBugLines: (lines) => `Selected buggy line(s): ${lines}`,
      formNoBugLines: "No buggy lines selected yet (select at least 1 line).",
      formParsonsHint:
        "Enter the steps in their CORRECT order (the test UI shuffles them automatically).",
      formStepPlaceholder: (idx) => `Step ${idx} (EN / Primary)`,
      formStepIdPlaceholder: "Indonesian text (optional)",
      formAddStep: "Add Step",
      formTemplateLabel: "Config / Code Template with ____",
      formTemplateHint:
        "Include ____ (at least 3 underscores) to mark the blank for learners.",
      formPatternsLabel: "Accepted Regex Patterns (1 pattern per line)",
      formPatternsHint:
        "Example: ^WAL$ or ^['\"]\\\\r\\\\n\\\\r\\\\n['\"]$. Must be valid JavaScript regular expressions.",
      formRegexTestLabel: "Test Answer Against Patterns (Optional)",
      formRegexTestPlaceholder: "Type a sample learner answer to test match...",
      formRegexMatches: "Matches at least 1 regex pattern!",
      formRegexNoMatch: "Does not match any pattern above yet.",
      formRegexInvalid: "One or more regex patterns are invalid.",
      formOptionsHint:
        "Add at least 2 options and select the radio button for the correct answer.",
      formOptionPlaceholder: (letter) => `Option ${letter} (EN / Primary)`,
      formOptionIdPlaceholder: "Indonesian text (optional)",
      formAddOption: "Add Option",
      formSaveQuestion: "Save Question to Overlay",
      formUpdateQuestion: "Update Question in Overlay",
      formSaving: "Saving...",
    },
    curriculumEditor: {
      badge: "SQLite Overlay • Read-Only Git",
      title: "Curriculum Editor",
      subtitle:
        "Upload new modules with a confirmation step, organize module units & lessons, or edit assessment questions cleanly without touching Git files.",
      tabModules: "Modules & Content",
      tabQuestions: "Question Editor",
      selectModuleLabel: "Select Module to Edit",
      uploadModuleButton: "Upload Module (.zip / .json)",
      newModuleButton: "New Module",
      exportZipButton: "Export .zip",
      exportJsonButton: "Export .json",
      openModuleButton: "Open Module",
      confirmBannerTitle: "Confirm Module Before Saving",
      confirmBannerUploadDesc: (filename) =>
        `"${filename}" parsed cleanly. Review metadata, Path/Milestone placement, and unit outline below, then click Confirm & Save.`,
      confirmBannerNewDesc:
        "Fill in module metadata, Path/Milestone placement, and unit outline below, then click Confirm & Save.",
      confirmAndSaveButton: "Confirm & Save Module",
      cancelDraftButton: "Cancel",
      saveOverlayButton: "Save Changes (Overlay)",
      savingButton: "Saving...",
      resetGitButton: "Reset to Git Version",
      confirmResetGit: "Click again to confirm Git Reset",
      deleteModuleButton: "Delete Module",
      confirmDeleteModule: "Click again to confirm Delete",
      savedSuccess: (moduleId, isNew) =>
        isNew
          ? `Module "${moduleId}" confirmed and saved to SQLite Overlay.`
          : `Saved edits to module "${moduleId}" in SQLite Overlay.`,
      resetSuccess: (moduleId) =>
        `Module "${moduleId}" restored to pristine Git version.`,
      deletedSuccess: (moduleId) =>
        `Custom module "${moduleId}" deleted from SQLite Overlay.`,
      hiddenGitSuccess: (moduleId) =>
        `Git module "${moduleId}" removed from active curriculum (Git files remain read-only and can be restored anytime).`,
      restoredGitSuccess: (moduleId) =>
        `Git module "${moduleId}" restored to active curriculum.`,
      deletedUnitSuccess: (unitId) =>
        `Unit/material "${unitId}" deleted and saved to SQLite Overlay.`,
      duplicateModuleButton: "Duplicate",
      duplicateUnitAria: "Duplicate unit/material",
      deleteUnitAria: "Delete unit/material",
      confirmDeleteUnitAria: "Click again to confirm deleting unit/material",
      cannotDeleteLastUnitTitle: "A module must keep at least 1 unit.",
      modulesCatalogHeading: (count) => `Active Modules (${count})`,
      searchModulesPlaceholder: "Search modules by title, ID, or domain...",
      noModulesMatchFilter: "No modules match your search.",
      editModuleRowButton: "Edit",
      unitsCountLabel: (count) => `${count} unit${count === 1 ? "" : "s"}`,
      hiddenGitModulesHeading: (count) => `Deleted Git Modules (${count})`,
      hiddenGitModulesDesc:
        "These built-in Git modules are hidden via SQLite Overlay (Git files in CURRICULUM_DIR stay untouched). Click Restore to bring any module back.",
      restoreGitModuleButton: "Restore",
      unsavedChangesNotice: "You have unsaved edits on this module.",
      confirmShort: "Sure?",
      editQuestionsShortcut: "Open Question Editor",
      metadataHeading: "Metadata & Placement",
      moduleIdLabel: "Module ID (kebab-case)",
      moduleTitleLabel: "Module Title (English)",
      domainLabel: "Domain",
      difficultyLabel: "Difficulty",
      estimatedHoursLabel: "Estimated Hours",
      pretestThresholdLabel: "Pre-test Skip Score (%)",
      posttestThresholdLabel: "Post-test Pass Score (%)",
      prerequisitesLabel: "Module Prerequisites",
      noPrerequisites: "No other modules available.",
      placementHeading: "Learning Path & Milestone Placement",
      placementHint:
        "Choose which Learning Path and Milestone this module appears under on the Dashboard.",
      addPlacementButton: "Add Placement",
      newMilestoneToggle: "+ New Milestone",
      existingMilestoneToggle: "Existing Milestone",
      newMilestoneIdPlaceholder: "new-milestone-id",
      newMilestoneTitlePlaceholder: "Milestone Title (English)",
      structureHeading: "Module Structure & Content",
      addLessonButton: "+ Lesson",
      addLabButton: "+ Lab",
      addCapstoneButton: "+ Capstone",
      selectUnitPrompt: "Select a unit on the left to edit its details.",
      unitTitleLabel: "Unit / Material Name (English)",
      feynmanPromptLabel: "Feynman Gate Prompt",
      markdownWriteTab: "Write Markdown",
      markdownPreviewTab: "Preview",
      lessonMarkdownLabel: "Lesson Content (Markdown / LaTeX Math / Mermaid / Step-Through)",
      labLevelLabel: "Lab Level",
      labRuntimeLabel: "Lab Runtime",
      starterFilesBadge: (count) => `${count} starter file(s) attached`,
      capstoneReadmeLabel: "Capstone README (Markdown)",
      capstoneCriteriaLabel: "Rubric Pass Criteria",
      capstoneGrillLabel: "Grill Me Questions",
      addItemButton: "Add Item",
      questionEditorTitle: "Active Questions",
      addQuestionButton: "Add Question",
      importJsonToggle: "Import JSON",
      resetQuestionsGitButton: "Reset to Git Defaults",
      confirmResetQuestionsGit: "Click again to Reset to Git",
      activeQuestionsHeading: (count) => `Active Questions (${count})`,
      hiddenGitNotice: (count) =>
        `${count} Git base question(s) are currently hidden in overlay. Click "Reset to Git Defaults" to restore them.`,
      sourceGit: "Git",
      sourceEdited: "Edited",
      sourceCustom: "Custom",
      revertGitButton: "Revert to Git",
      hideGitButton: "Delete",
      moveUpAria: "Move up",
      moveDownAria: "Move down",
      englishOnlyHint:
        "Lesson & question content follows the active app language (default: Indonesian). Module, material, unit names, and technical terms remain in English.",
      contentLanguageLabel: "Content Language",
    },
  },
};
