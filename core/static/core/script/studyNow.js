document.addEventListener("DOMContentLoaded", () => {
    // Initialize Lucide Icons
    if (window.lucide) {
        lucide.createIcons();
    }
    // -------------------------------------------------------------
    // Helper: Retrieve CSRF Token from Django Cookie
    // -------------------------------------------------------------
    function getCookie(name) {
        let cookieValue = null;
        if (document.cookie && document.cookie !== '') {
            const cookies = document.cookie.split(';');
            for (let i = 0; i < cookies.length; i++) {
                const cookie = cookies[i].trim();
                if (cookie.substring(0, name.length + 1) === (name + '=')) {
                    cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                    break;
                }
            }
        }
        return cookieValue;
    }
    const csrftoken = getCookie('csrftoken');
    // -------------------------------------------------------------
    // DOM Elements Map
    // -------------------------------------------------------------
    const setupCard = document.getElementById("setup-card") || document.querySelector(".quiz-setup-card");
    
    // Select Elements
    const fileSelect = document.getElementById("file-select");
    const difficultySelect = document.getElementById("difficulty-select");
    const questionsCountSelect = document.getElementById("questions-count");
    const modeSelect = document.getElementById("quiz-mode");
    
    const startAiBtn = document.getElementById("start-quiz-btn");
    const skeletonLoader = document.getElementById("skeleton-loader");
    // Standard Quiz Elements
    const activeQuizCard = document.getElementById("active-quiz-card");
    const currentQNum = document.getElementById("current-q-num");
    const totalQNum = document.getElementById("total-q-num");
    const timerDisplay = document.getElementById("timer-display");
    const bookmarkBtn = document.getElementById("bookmark-btn");
    const bookmarkIcon = document.getElementById("bookmark-icon");
    const questionTypeBadge = document.getElementById("question-type-badge");
    const questionText = document.getElementById("question-text");
    const optionsContainer = document.getElementById("options-container");
    const skipBtn = document.getElementById("skip-btn");
    const nextBtn = document.getElementById("next-btn");
    // Flashcard Module Elements
    const activeFlashcardCard = document.getElementById("active-flashcard-card");
    const fcCurrentNum = document.getElementById("fc-current-num");
    const fcTotalNum = document.getElementById("fc-total-num");
    const fcShuffleBtn = document.getElementById("fc-shuffle-btn");
    const fcFavoriteBtn = document.getElementById("fc-favorite-btn");
    const fcStarIcon = document.getElementById("fc-star-icon");
    const flashcardElement = document.getElementById("flashcard-element");
    const flashcardInner = document.getElementById("flashcard-inner");
    const fcFrontText = document.getElementById("fc-front-text");
    const fcBackText = document.getElementById("fc-back-text");
    const fcPrevBtn = document.getElementById("fc-prev-btn");
    const fcNextBtn = document.getElementById("fc-next-btn");
    // Summary & Results Elements
    const resultsCard = document.getElementById("results-card");
    const finalScoreText = document.getElementById("final-score-text");
    const reviewListContainer = document.getElementById("review-list-container");
    const restartQuizBtn = document.getElementById("restart-quiz-btn");
    const saveResultsBtn = document.getElementById("save-results-btn");
    // History Table Elements
    const historyTableBody = document.getElementById("history-table-body");
    const historySearchInput = document.getElementById("history-search-input");
    let cachedHistoryData = []; // holds the last successful fetch so search can filter without re-hitting the server
    // -------------------------------------------------------------
    // Custom UI Dropdown Controller Component Function
    // -------------------------------------------------------------
function initCustomDropdown(dropdownId, selectId, labelId) {
    const customDropdown = document.getElementById(dropdownId);
    if (!customDropdown) return;
    
    const trigger = customDropdown.querySelector(".custom-dropdown-trigger");
    const label = document.getElementById(labelId);
    const nativeSelect = document.getElementById(selectId);
    const items = customDropdown.querySelectorAll(".dropdown-item:not(.disabled)");

    if (trigger) {
        trigger.addEventListener("click", (e) => {
            e.stopPropagation();
            // Close any other open dropdowns
            document.querySelectorAll(".custom-dropdown.open").forEach(dd => {
                if (dd !== customDropdown) dd.classList.remove("open");
            });
            customDropdown.classList.toggle("open");
        });
    }

    items.forEach(item => {
        item.addEventListener("click", (e) => {
            e.stopPropagation();
            const val = item.getAttribute("data-value");
            const itemSpan = item.querySelector("span");
            const itemText = itemSpan ? itemSpan.textContent : item.textContent;

            if (nativeSelect) {
                nativeSelect.value = val;
                nativeSelect.dispatchEvent(new Event("change"));
            }
            if (label) {
                label.textContent = itemText;
            }

            items.forEach(i => i.classList.remove("active"));
            item.classList.add("active");
            customDropdown.classList.remove("open");

            if (window.lucide) {
                lucide.createIcons();
            }
        });
    });
}

    // Initialize custom dropdowns
    initCustomDropdown("custom-file-dropdown", "file-select", "selected-file-label");
    initCustomDropdown("custom-difficulty-dropdown", "difficulty-select", "selected-difficulty-label");
    initCustomDropdown("custom-count-dropdown", "questions-count", "selected-count-label");
    initCustomDropdown("custom-mode-dropdown", "quiz-mode", "selected-mode-label");
    // Global document click listener to close open dropdowns
    document.addEventListener("click", () => {
        document.querySelectorAll(".custom-dropdown.open").forEach(dd => {
            dd.classList.remove("open");
        });
    });
    // -------------------------------------------------------------
    // State Variables
    // -------------------------------------------------------------
    let activeQuestions = [];
    let activeSessionId = null;
    let currentIdx = 0;
    let userAnswers = {};
    let bookmarkedItems = new Set();
    
    // Flashcard State
    let fcIdx = 0;
    let fcIsFlipped = false;
    // Timer State
    let timerInterval = null;
    let timeLeft = 3600; // 60 minutes in seconds
    // Initial Load
    fetchExamHistory();
    // -------------------------------------------------------------
    // Event Handler: Start Assessment (SweetAlert2 Processing Modal)
    // -------------------------------------------------------------
    if (startAiBtn) {
        startAiBtn.addEventListener("click", async () => {
            const fileId = fileSelect ? fileSelect.value : "";
            const difficulty = difficultySelect ? difficultySelect.value : "intermediate";
            const questionsCount = questionsCountSelect ? questionsCountSelect.value : "10";
            const mode = modeSelect ? modeSelect.value : "mixed";
            if (!fileId) {
                Swal.fire({
                    icon: 'warning',
                    title: 'No Document Selected',
                    text: 'Please select an uploaded document from your library before launching a session.',
                    confirmButtonColor: 'var(--clay-primary, #6b705c)'
                });
                return;
            }
            // Launch SweetAlert2 Loading Modal
            Swal.fire({
                title: 'Generating Study Session...',
                html: `
                    <div style="margin-top: 10px; font-size: 0.95rem; color: var(--ink-muted, #555);">
                        <p>AI is analyzing your note and drafting assessment items...</p>
                        <div style="display: flex; justify-content: center; align-items: center; margin-top: 15px;">
                            <style>
                                @keyframes pulse-ring {
                                    0% { transform: scale(0.95); opacity: 0.8; }
                                    50% { transform: scale(1.05); opacity: 1; }
                                    100% { transform: scale(0.95); opacity: 0.8; }
                                }
                                .ai-loading-pulse {
                                    animation: pulse-ring 1.5s infinite ease-in-out;
                                    font-size: 2rem;
                                }
                            </style>
                            <span class="ai-loading-pulse">✨🧠⚡</span>
                        </div>
                    </div>
                `,
                allowOutsideClick: false,
                allowEscapeKey: false,
                showConfirmButton: false,
                didOpen: () => {
                    Swal.showLoading();
                }
            });
            try {
                const response = await fetch('/api/study/start/', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': csrftoken
                    },
                    body: JSON.stringify({
                        file_id: fileId,
                        difficulty: difficulty,
                        questions_count: questionsCount,
                        mode: mode
                    })
                });
                const data = await response.json();
                if (data.status === "success" && data.items && data.items.length > 0) {
                    activeSessionId = data.session_id;
                    activeQuestions = data.items;
                    userAnswers = {};
                    bookmarkedItems.clear();
                    if (setupCard) setupCard.style.display = "none";
                    if (mode === "flashcards") {
                        if (activeFlashcardCard) activeFlashcardCard.style.display = "block";
                        fcIdx = 0;
                        loadFlashcard();
                    } else {
                        if (activeQuizCard) activeQuizCard.style.display = "block";
                        currentIdx = 0;
                        timeLeft = 3600;
                        loadQuestion();
                        startTimer();
                    }
                    if (window.lucide) {
                        lucide.createIcons();
                    }
                    // Success Toast Notification
                    Swal.fire({
                        icon: 'success',
                        title: 'Ready to Study!',
                        text: `Generated ${data.items.length} items successfully.`,
                        timer: 1800,
                        showConfirmButton: false,
                        toast: true,
                        position: 'top-end'
                    });
                } else {
                    throw new Error(data.message || 'Unable to generate analysis content.');
                }
            } catch (err) {
                if (setupCard) setupCard.style.display = "block";
                Swal.fire({
                    icon: 'error',
                    title: 'Session Error',
                    text: err.message || 'Failed to start study session. Please try again.',
                    confirmButtonColor: 'var(--clay-primary, #6b705c)'
                });
            }
        });
    }
    // -------------------------------------------------------------
    // Quiz View Logic
    // -------------------------------------------------------------
    function loadQuestion() {
        const item = activeQuestions[currentIdx];
        if (currentQNum) currentQNum.textContent = currentIdx + 1;
        if (totalQNum) totalQNum.textContent = activeQuestions.length;
        if (questionTypeBadge) questionTypeBadge.textContent = item.type || "Question";
        if (questionText) questionText.textContent = item.question;
        // Bookmark status toggle
        if (bookmarkIcon) {
            bookmarkIcon.setAttribute("fill", bookmarkedItems.has(item.id) ? "var(--clay-primary)" : "none");
        }
        if (optionsContainer) {
            optionsContainer.innerHTML = "";
            if (item.options && item.options.length > 0) {
                item.options.forEach((opt, idx) => {
                    const optId = `opt_${item.id}_${idx}`;
                    const optionDiv = document.createElement("div");
                    optionDiv.className = "option-item";
                    const isChecked = userAnswers[item.id] === opt;
                    if (isChecked) {
                        optionDiv.style.borderColor = "var(--clay-primary)";
                        optionDiv.style.background = "var(--clay-primary-soft)";
                    }
                    optionDiv.innerHTML = `
                        <input type="radio" id="${optId}" name="q_options_${item.id}" value="${opt}" ${isChecked ? 'checked' : ''}>
                        <label for="${optId}" style="cursor: pointer; width: 100%; font-size: 0.95rem; font-weight: 500; color: var(--ink);">${opt}</label>
                    `;
                    optionDiv.addEventListener("click", () => {
                        const radio = optionDiv.querySelector('input[type="radio"]');
                        radio.checked = true;
                        userAnswers[item.id] = opt;
                        
                        Array.from(optionsContainer.children).forEach(child => {
                            child.style.borderColor = "var(--clay-bg-alt)";
                            child.style.background = "var(--clay-bg)";
                        });
                        optionDiv.style.borderColor = "var(--clay-primary)";
                        optionDiv.style.background = "var(--clay-primary-soft)";
                    });
                    optionsContainer.appendChild(optionDiv);
                });
            }
        }
        if (nextBtn) {
            const btnSpan = nextBtn.querySelector("span");
            if (btnSpan) {
                btnSpan.textContent = (currentIdx === activeQuestions.length - 1) ? "Submit Assessment" : "Next Question";
            } else {
                nextBtn.textContent = (currentIdx === activeQuestions.length - 1) ? "Submit Assessment" : "Next Question";
            }
        }
    }
    if (bookmarkBtn) {
        bookmarkBtn.addEventListener("click", () => {
            const item = activeQuestions[currentIdx];
            if (bookmarkedItems.has(item.id)) {
                bookmarkedItems.delete(item.id);
                if (bookmarkIcon) bookmarkIcon.setAttribute("fill", "none");
            } else {
                bookmarkedItems.add(item.id);
                if (bookmarkIcon) bookmarkIcon.setAttribute("fill", "var(--clay-primary)");
            }
        });
    }
    if (skipBtn) skipBtn.addEventListener("click", advanceQuestion);
    if (nextBtn) nextBtn.addEventListener("click", advanceQuestion);
    function advanceQuestion() {
        if (currentIdx < activeQuestions.length - 1) {
            currentIdx++;
            loadQuestion();
        } else {
            submitQuizSession();
        }
    }
    // -------------------------------------------------------------
    // Timer Logic
    // -------------------------------------------------------------
    function startTimer() {
        clearInterval(timerInterval);
        timerInterval = setInterval(() => {
            timeLeft--;
            const mins = Math.floor(timeLeft / 60);
            const secs = timeLeft % 60;
            if (timerDisplay) {
                timerDisplay.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
            }
            if (timeLeft <= 0) {
                clearInterval(timerInterval);
                Swal.fire({
                    icon: 'info',
                    title: 'Time Expired',
                    text: 'Your allocated time has ended. Auto-submitting assessment.',
                    timer: 2000,
                    showConfirmButton: false
                }).then(() => {
                    submitQuizSession();
                });
            }
        }, 1000);
    }
    // -------------------------------------------------------------
    // Flashcard Module Logic
    // -------------------------------------------------------------
    function loadFlashcard() {
        fcIsFlipped = false;
        if (flashcardInner) flashcardInner.style.transform = "rotateY(0deg)";
        const item = activeQuestions[fcIdx];
        if (fcCurrentNum) fcCurrentNum.textContent = fcIdx + 1;
        if (fcTotalNum) fcTotalNum.textContent = activeQuestions.length;
        if (fcFrontText) fcFrontText.textContent = item.question || item.front;
        if (fcBackText) fcBackText.textContent = item.explanation || item.back || (item.correct ? `Answer: ${item.correct}` : "No details provided.");
        if (fcPrevBtn) {
            fcPrevBtn.style.opacity = fcIdx === 0 ? "0.5" : "1";
            fcPrevBtn.style.pointerEvents = fcIdx === 0 ? "none" : "auto";
        }
    }
    if (flashcardElement) {
        flashcardElement.addEventListener("click", () => {
            fcIsFlipped = !fcIsFlipped;
            if (flashcardInner) {
                flashcardInner.style.transform = fcIsFlipped ? "rotateY(180deg)" : "rotateY(0deg)";
            }
        });
    }
    if (fcPrevBtn) {
        fcPrevBtn.addEventListener("click", () => {
            if (fcIdx > 0) {
                fcIdx--;
                loadFlashcard();
            }
        });
    }
    if (fcNextBtn) {
        fcNextBtn.addEventListener("click", () => {
            if (fcIdx < activeQuestions.length - 1) {
                fcIdx++;
                loadFlashcard();
            } else {
                Swal.fire({
                    icon: 'success',
                    title: 'Deck Completed!',
                    text: 'You have reviewed all generated flashcards.',
                    confirmButtonColor: 'var(--clay-primary)'
                }).then(() => {
                    if (activeFlashcardCard) activeFlashcardCard.style.display = "none";
                    if (setupCard) setupCard.style.display = "block";
                });
            }
        });
    }
    if (fcShuffleBtn) {
        fcShuffleBtn.addEventListener("click", () => {
            activeQuestions.sort(() => Math.random() - 0.5);
            fcIdx = 0;
            loadFlashcard();
        });
    }
    if (fcFavoriteBtn) {
        fcFavoriteBtn.addEventListener("click", () => {
            const item = activeQuestions[fcIdx];
            if (bookmarkedItems.has(item.id)) {
                bookmarkedItems.delete(item.id);
                if (fcStarIcon) fcStarIcon.setAttribute("fill", "none");
            } else {
                bookmarkedItems.add(item.id);
                if (fcStarIcon) fcStarIcon.setAttribute("fill", "var(--clay-primary)");
            }
        });
    }
    // -------------------------------------------------------------
    // Session Submission with Custom SweetAlert2 Score Modal
    // -------------------------------------------------------------

    async function submitQuizSession() {
        clearInterval(timerInterval);
        if (activeQuizCard) activeQuizCard.style.display = "none";
        // Processing Alert
        Swal.fire({
            title: 'Evaluating Quiz Answers...',
            html: 'Gemini AI is calculating your score and drafting feedback...',
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });
        try {
            const response = await fetch('/api/study/submit/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': csrftoken
                },
                body: JSON.stringify({
                    session_id: activeSessionId,
                    answers: userAnswers
                })
            });
            const data = await response.json();
            Swal.close();
            if (data.status === "success") {
                // Populate behind-the-scenes summary card for fallback view
                if (resultsCard) resultsCard.style.display = "block";
                if (finalScoreText) finalScoreText.textContent = `${data.score} / ${data.total} (${data.percentage}%)`;
                if (reviewListContainer) {
                    reviewListContainer.innerHTML = "";
                    data.review.forEach((item, idx) => {
                        const reviewItemDiv = document.createElement("div");
                        reviewItemDiv.style.cssText = "margin-bottom: 16px; padding: 16px; border-radius: var(--radius-sm); border-left: 4px solid " + (item.is_correct ? '#137333' : '#c5221f') + "; background: var(--clay-bg); border-top: 1px solid var(--clay-bg-alt); border-right: 1px solid var(--clay-bg-alt); border-bottom: 1px solid var(--clay-bg-alt);";
                        reviewItemDiv.innerHTML = `
                            <div style="font-weight: 700; font-size: 0.95rem; margin-bottom: 6px; color: var(--ink);">Item ${idx + 1}: ${item.question}</div>
                            <div style="font-size: 0.85rem; margin-bottom: 4px; color: var(--ink-muted);">Your Answer: <strong style="color: ${item.is_correct ? '#137333' : '#c5221f'};">${item.user_answer || 'No Answer'}</strong></div>
                            <div style="font-size: 0.85rem; margin-bottom: 8px; color: var(--ink-muted);">Correct Answer: <strong style="color: #137333;">${item.correct_answer}</strong></div>
                            <div style="font-size: 0.85rem; background: var(--clay-bg-alt); padding: 10px; border-radius: 6px; color: var(--ink);">
                                <i data-lucide="sparkles" style="width: 14px; height: 14px; vertical-align: middle; margin-right: 4px; color: var(--clay-primary);"></i>
                                <strong>AI Explanation:</strong> ${item.explanation || 'No explanation available.'}
                            </div>
                        `;
                        reviewListContainer.appendChild(reviewItemDiv);
                    });
                }
                // Determine Lucide Icon, Theme Accent, and AI Remarks based on percentage
                let iconName = 'trophy';
                let iconClass = 'swal2-lucide-icon success';
                let remarkText = 'Outstanding Mastery! Exceptional understanding of the material.';
                
                if (data.percentage < 50) {
                    iconName = 'alert-triangle';
                    iconClass = 'swal2-lucide-icon error';
                    remarkText = 'Needs Improvement. Review your notes and try retaking the module.';
                } else if (data.percentage < 80) {
                    iconName = 'award';
                    iconClass = 'swal2-lucide-icon warning';
                    remarkText = 'Solid Performance! You have a good grasp, but key areas need review.';
                }
                // Render SweetAlert2 Score Modal with Lucide Icon Header & Performance Table
                await Swal.fire({
                    title: '',
                    html: `
                        <div class="swal-score-wrapper">
                            <!-- Custom Lucide Header Badge -->
                            <div class="${iconClass}">
                                <i data-lucide="${iconName}" style="width: 32px; height: 32px;"></i>
                            </div>
                            <h2 style="font-size: 1.4rem; font-weight: 700; color: var(--ink); margin-bottom: 4px;">Assessment Complete!</h2>
                            <p style="font-size: 0.9rem; color: var(--ink-muted); margin-bottom: 16px;">Here is your performance breakdown for this study session.</p>
                            <!-- Performance Metrics Summary Cards -->
                            <div style="display: flex; justify-content: space-between; gap: 10px; margin-bottom: 16px;">
                                <div style="flex: 1; background: var(--clay-bg, #f8fafc); border: 1px solid var(--clay-bg-alt, #e2e8f0); border-radius: 8px; padding: 12px; text-align: center;">
                                    <span style="font-size: 0.75rem; text-transform: uppercase; font-weight: 700; color: var(--ink-muted, #64748b); display: block; margin-bottom: 4px;">Score</span>
                                    <strong style="font-size: 1.2rem; color: var(--clay-primary, #2b5329);">${data.score} / ${data.total}</strong>
                                </div>
                                <div style="flex: 1; background: var(--clay-bg, #f8fafc); border: 1px solid var(--clay-bg-alt, #e2e8f0); border-radius: 8px; padding: 12px; text-align: center;">
                                    <span style="font-size: 0.75rem; text-transform: uppercase; font-weight: 700; color: var(--ink-muted, #64748b); display: block; margin-bottom: 4px;">Percentage</span>
                                    <strong style="font-size: 1.2rem; color: var(--clay-primary, #2b5329);">${data.percentage}%</strong>
                                </div>
                            </div>
                            <!-- Remarks Box -->
                            <div style="background: var(--clay-primary-soft, #f0f2eb); border-left: 4px solid var(--clay-primary, #2b5329); padding: 12px; border-radius: 6px; font-size: 0.88rem; text-align: left; color: var(--ink, #1e293b); margin-bottom: 20px; display: flex; gap: 8px; align-items: flex-start;">
                                <i data-lucide="sparkles" style="width: 18px; height: 18px; color: var(--clay-primary, #2b5329); flex-shrink: 0; margin-top: 2px;"></i>
                                <div>
                                    <strong>AI Assessment Remark:</strong><br/>
                                    <span>${remarkText}</span>
                                </div>
                            </div>
                            <!-- Detailed Question Breakdown Table -->
                            <div style="text-align: left; margin-bottom: 8px;">
                                <strong style="font-size: 0.85rem; color: var(--ink-muted, #64748b); text-transform: uppercase; letter-spacing: 0.5px;">Question Breakdown</strong>
                            </div>
                            <div style="max-height: 180px; overflow-y: auto; border: 1px solid var(--clay-bg-alt, #e2e8f0); border-radius: 8px;">
                                <table style="width: 100%; border-collapse: collapse; font-size: 0.85rem; text-align: left;">
                                    <thead style="background: var(--clay-bg, #f8fafc); sticky: top: 0;">
                                        <tr style="border-bottom: 1px solid var(--clay-bg-alt, #e2e8f0);">
                                            <th style="padding: 8px 12px;">#</th>
                                            <th style="padding: 8px 12px;">Your Selection</th>
                                            <th style="padding: 8px 12px;">Result</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${data.review.map((item, idx) => `
                                            <tr style="border-bottom: 1px solid var(--clay-bg-alt, #e2e8f0);">
                                                <td style="padding: 8px 12px; font-weight: 600;">Q${idx + 1}</td>
                                                <td style="padding: 8px 12px; max-width: 140px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.user_answer || 'Skipped'}</td>
                                                <td style="padding: 8px 12px;">
                                                    <span style="display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: ${item.is_correct ? '#137333' : '#c5221f'};">
                                                        <i data-lucide="${item.is_correct ? 'check-circle-2' : 'x-circle'}" style="width: 14px; height: 14px;"></i>
                                                        ${item.is_correct ? 'Correct' : 'Incorrect'}
                                                    </span>
                                                </td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    `,
                    width: '520px',
                    showConfirmButton: true,
                    confirmButtonText: 'Review Detailed Explanations',
                    confirmButtonColor: 'var(--clay-primary, #2b5329)',
                    showDenyButton: true,
                    denyButtonText: 'Retake Session',
                    denyButtonColor: 'var(--clay-bg-alt, #64748b)',
                    didOpen: () => {
                        if (window.lucide) {
                            lucide.createIcons();
                        }
                    }
                }).then((result) => {
                    if (result.isDenied) {
                        if (resultsCard) resultsCard.style.display = "none";
                        if (setupCard) setupCard.style.display = "block";
                    }
                });
                fetchExamHistory();
            } else {
                throw new Error(data.message || 'Unable to submit assessment.');
            }
        } catch (err) {
            if (activeQuizCard) activeQuizCard.style.display = "block";
            Swal.fire({
                icon: 'error',
                title: 'Submission Error',
                text: err.message || 'Failed to submit study session. Please try again.',
                confirmButtonColor: 'var(--clay-primary, #6b705c)'
            });
        }
    }
    // -------------------------------------------------------------
    // Results Action Listeners
    // -------------------------------------------------------------
    if (restartQuizBtn) {
        restartQuizBtn.addEventListener("click", () => {
            if (resultsCard) resultsCard.style.display = "none";
            if (setupCard) setupCard.style.display = "block";
        });
    }
    if (saveResultsBtn) {
        saveResultsBtn.addEventListener("click", () => {
            Swal.fire({
                icon: 'success',
                title: 'Saved!',
                text: 'Your session results have been successfully saved to your dashboard history.',
                confirmButtonColor: 'var(--clay-primary)'
            });
        });
    }
    // -------------------------------------------------------------
    // History Data Retrieval Logic
    // -------------------------------------------------------------
    // Renders skeleton shimmer rows while the history table is loading.
    function renderHistorySkeleton(rows = 4) {
        if (!historyTableBody) return;
        let html = "";
        for (let i = 0; i < rows; i++) {
            html += `
                <tr class="history-skeleton-row">
                    <td><span class="skeleton-shimmer short" style="height: 14px;"></span></td>
                    <td><span class="skeleton-shimmer medium" style="height: 14px;"></span></td>
                    <td><span class="skeleton-shimmer short" style="height: 14px; width: 60px;"></span></td>
                    <td><span class="skeleton-shimmer short" style="height: 14px; width: 50px;"></span></td>
                    <td>
                        <div style="display: flex; gap: 8px;">
                            <span class="skeleton-shimmer" style="height: 28px; width: 28px; border-radius: var(--radius-sm, 8px);"></span>
                            <span class="skeleton-shimmer" style="height: 28px; width: 28px; border-radius: var(--radius-sm, 8px);"></span>
                        </div>
                    </td>
                </tr>
            `;
        }
        historyTableBody.innerHTML = html;
    }
    // Renders the actual rows for a given list of history items (used for
    // both the full fetch and for filtered/searched results).
    function renderHistoryRows(items) {
        if (!historyTableBody) return;
        if (!items || items.length === 0) {
            historyTableBody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align: center; color: var(--ink-muted); padding: 16px;">
                        No previous study sessions recorded.
                    </td>
                </tr>
            `;
            return;
        }
        historyTableBody.innerHTML = "";
        items.forEach(item => {
            const tr = document.createElement("tr");
            tr.dataset.sessionId = item.id;
            tr.innerHTML = `
                <td>${item.date}</td>
                <td><strong>${item.document_name}</strong></td>
                <td><span class="badge">${item.mode}</span></td>
                <td><strong>${item.score}</strong> <span style="color: var(--ink-muted); font-size: 0.8rem;">(${item.percentage}%)</span></td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button type="button" class="history-action-btn history-view-btn" data-id="${item.id}" title="View study activity, score & mistakes">
                            <i data-lucide="eye" style="width: 15px; height: 15px;"></i>
                        </button>
                        <button type="button" class="history-action-btn history-delete-btn" data-id="${item.id}" title="Delete this session">
                            <i data-lucide="trash-2" style="width: 15px; height: 15px;"></i>
                        </button>
                    </div>
                </td>
            `;
            historyTableBody.appendChild(tr);
        });
        if (window.lucide) {
            lucide.createIcons();
        }
    }
    async function fetchExamHistory() {
        if (!historyTableBody) return;
        renderHistorySkeleton();
        try {
            const response = await fetch('/api/study/history/', {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            const data = await response.json();
            if (data.status === "success" && data.history) {
                cachedHistoryData = data.history;
                renderHistoryRows(cachedHistoryData);
            } else {
                renderHistoryRows([]);
            }
        } catch (err) {
            console.error("Error retrieving assessment history:", err);
            if (historyTableBody) {
                historyTableBody.innerHTML = `
                    <tr>
                        <td colspan="5" style="text-align: center; color: var(--ink-muted); padding: 16px;">
                            Unable to load study activity right now.
                        </td>
                    </tr>
                `;
            }
        }
    }
    // Client-side search/filter across the already-fetched history data
    // (matches on the uploaded note name or the quiz/study mode).
    if (historySearchInput) {
        historySearchInput.addEventListener("input", () => {
            const query = historySearchInput.value.trim().toLowerCase();
            if (!query) {
                renderHistoryRows(cachedHistoryData);
                return;
            }
            const filtered = cachedHistoryData.filter(item =>
                (item.document_name || "").toLowerCase().includes(query) ||
                (item.mode || "").toLowerCase().includes(query)
            );
            renderHistoryRows(filtered);
        });
    }
    // View & Delete action handling (event delegation so it also works
    // for rows re-rendered after a search filter).
    if (historyTableBody) {
        historyTableBody.addEventListener("click", (e) => {
            const viewBtn = e.target.closest(".history-view-btn");
            const deleteBtn = e.target.closest(".history-delete-btn");
            if (viewBtn) {
                viewStudyActivity(viewBtn.dataset.id);
            } else if (deleteBtn) {
                deleteStudyActivity(deleteBtn.dataset.id);
            }
        });
    }
    // Fetches and displays the score + mistakes for one past session.
async function viewStudyActivity(sessionId) {
        Swal.fire({
            title: 'Loading activity...',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });
 
        try {
            const response = await fetch(`/api/study/history/${sessionId}/`, {
                method: 'GET',
                headers: { 'Content-Type': 'application/json' }
            });
            const data = await response.json();
 
            if (data.status !== "success") {
                throw new Error(data.message || "Unable to load this study session.");
            }
 
            const mistakesHtml = data.mistakes && data.mistakes.length > 0
                ? data.mistakes.map((m, idx) => `
                    <div class="result-item incorrect">
                        <strong>Q${idx + 1}. ${m.question}</strong>
                        <p style="margin: 6px 0 0 0; font-size: 0.85rem;">
                            Your answer: <span style="color: #c5221f; font-weight: 600;">${m.user_answer || 'Skipped'}</span><br>
                            Correct answer: <span style="color: #137333; font-weight: 600;">${m.correct_answer}</span>
                        </p>
                        <div class="ai-explanation-box">${m.explanation || 'No explanation available.'}</div>
                    </div>
                `).join('')
                : `<p style="text-align:center; color: var(--ink-muted); padding: 12px;">No mistakes — great job on this session!</p>`;
 
            Swal.fire({
                title: `${data.document_name}`,
                width: '600px',
                html: `
                    <div style="text-align: left;">
                        <div style="display: flex; justify-content: space-between; align-items: center; background: var(--clay-bg, #f8fafc); border: 1px solid var(--clay-bg-alt, #e2e8f0); border-radius: var(--radius-sm, 8px); padding: 12px 16px; margin-bottom: 16px; font-size: 0.85rem;">
                            <span><strong>Date:</strong> ${data.date}</span>
                            <span><strong>Mode:</strong> ${data.mode}</span>
                            <span><strong>Score:</strong> ${data.score}/${data.total} (${data.percentage}%)</span>
                        </div>
                        <h4 style="font-size: 0.95rem; margin-bottom: 10px;">Mistakes to Review</h4>
                        <div style="max-height: 320px; overflow-y: auto; padding-right: 4px;">
                            ${mistakesHtml}
                        </div>
                    </div>
                `,
                confirmButtonText: 'Close',
                confirmButtonColor: 'var(--clay-primary, #6b705c)'
            });
        } catch (err) {
            Swal.fire({
                icon: 'error',
                title: 'Unable to Load',
                text: err.message || 'Something went wrong loading this study session.',
                confirmButtonColor: 'var(--clay-primary, #6b705c)'
            });
        }
    }
 
    // Confirms and deletes one past session from the history.
    async function deleteStudyActivity(sessionId) {
        const confirmResult = await Swal.fire({
            icon: 'warning',
            title: 'Delete this study session?',
            text: 'This will permanently remove it from your study activity history.',
            showCancelButton: true,
            confirmButtonText: 'Delete',
            confirmButtonColor: '#e55353',
            cancelButtonText: 'Cancel'
        });
 
        if (!confirmResult.isConfirmed) return;
 
        try {
            const response = await fetch(`/api/study/history/${sessionId}/delete/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': csrftoken
                }
            });
            const data = await response.json();
 
            if (data.status === "success") {
                cachedHistoryData = cachedHistoryData.filter(item => String(item.id) !== String(sessionId));
                renderHistoryRows(cachedHistoryData);
                Swal.fire({
                    icon: 'success',
                    title: 'Deleted',
                    text: 'Study session removed from your history.',
                    timer: 1500,
                    showConfirmButton: false
                });
            } else {
                throw new Error(data.message || 'Unable to delete this session.');
            }
        } catch (err) {
            Swal.fire({
                icon: 'error',
                title: 'Delete Failed',
                text: err.message || 'Something went wrong deleting this session.',
                confirmButtonColor: 'var(--clay-primary, #6b705c)'
            });
        }
    }
 
    // -------------------------------------------------------------
    // Optional Helpers for External Triggering
    // -------------------------------------------------------------
    window.selectModeAndStartSession = async function(fileId) {
        if (!fileId) {
            Swal.fire({
                icon: 'warning',
                title: 'No Document Selected',
                text: 'Please select an uploaded note first.',
                confirmButtonColor: 'var(--clay-primary, #6b705c)'
            });
            return;
        }
 
        const result = await Swal.fire({
            title: 'Choose Study Mode',
            text: 'How would you like to study this note?',
            icon: 'question',
            showCancelButton: true,
            showDenyButton: true,
            confirmButtonText: 'Quiz Mode 📝',
            denyButtonText: 'Flashcards 🎴',
            cancelButtonText: 'Cancel',
            confirmButtonColor: '#2b5329',
            denyButtonColor: '#6b705c',
            cancelButtonColor: '#888'
        });
 
        if (result.isDismissed) return;
 
        const selectedMode = result.isConfirmed ? 'quiz' : 'flashcards';
 
        if (fileSelect) fileSelect.value = fileId;
        if (modeSelect) modeSelect.value = selectedMode;
 
        executeStartExamSession(fileId, selectedMode);
    };
 
    window.executeStartExamSession = async function(fileId, mode) {
        Swal.fire({
            title: 'Generating Study Session...',
            html: `
                <div style="margin-top: 10px; font-size: 0.95rem; color: #555;">
                    <p>AI is analyzing your note and drafting questions...</p>
                    <div style="display: flex; justify-content: center; align-items: center; margin-top: 15px;">
                        <style>
                            @keyframes pulse-ring {
                                0% { transform: scale(0.95); opacity: 0.8; }
                                50% { transform: scale(1.05); opacity: 1; }
                                100% { transform: scale(0.95); opacity: 0.8; }
                            }
                            .ai-loading-pulse {
                                animation: pulse-ring 1.5s infinite ease-in-out;
                                font-size: 2rem;
                            }
                        </style>
                        <span class="ai-loading-pulse">✨🧠⚡</span>
                    </div>
                </div>
            `,
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });
 
        try {
            const response = await fetch('/api/study/start/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCookie('csrftoken')
                },
                body: JSON.stringify({
                    file_id: fileId,
                    difficulty: 'intermediate',
                    questions_count: 10,
                    mode: mode
                })
            });
 
            const data = await response.json();
 
            if (data.status === "success" && data.items && data.items.length > 0) {
                activeSessionId = data.session_id;
                activeQuestions = data.items;
                userAnswers = {};
                bookmarkedItems.clear();
 
                if (setupCard) setupCard.style.display = "none";
 
                if (mode === "flashcards") {
                    if (activeFlashcardCard) activeFlashcardCard.style.display = "block";
                    fcIdx = 0;
                    loadFlashcard();
                } else {
                    if (activeQuizCard) activeQuizCard.style.display = "block";
                    currentIdx = 0;
                    timeLeft = 3600;
                    loadQuestion();
                    startTimer();
                }
 
                if (window.lucide) {
                    lucide.createIcons();
                }
 
                Swal.fire({
                    icon: 'success',
                    title: 'Ready to Study!',
                    text: `Generated ${data.items.length} ${mode} items successfully.`,
                    timer: 1800,
                    showConfirmButton: false,
                    toast: true,
                    position: 'top-end'
                });
 
            } else {
                throw new Error(data.message || 'Failed to generate study items.');
            }
        } catch (err) {
            if (setupCard) setupCard.style.display = "block";
 
            Swal.fire({
                icon: 'error',
                title: 'Generation Failed',
                text: err.message || 'Could not start exam session.',
                confirmButtonColor: '#2b5329'
            });
        }
    };
});