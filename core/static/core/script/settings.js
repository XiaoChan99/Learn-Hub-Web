document.addEventListener('DOMContentLoaded', () => {
    // 0. Initialize Lucide icons
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }

    // 0b. Apply saved theme on EVERY page load (not just the settings pages),
    // so dark mode is consistent site-wide even though it's stored client-side.
    (function applySavedTheme() {
        const savedTheme = localStorage.getItem('theme');
        const htmlElement = document.documentElement;
        if (savedTheme === 'dark') {
            htmlElement.setAttribute('data-theme', 'dark');
            document.body.classList.add('dark-mode');
        } else {
            htmlElement.removeAttribute('data-theme');
            document.body.classList.remove('dark-mode');
        }
        const settingsThemeIcon = document.getElementById('settings-theme-icon');
        if (settingsThemeIcon) {
            settingsThemeIcon.setAttribute('data-lucide', savedTheme === 'dark' ? 'sun' : 'moon');
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    })();

    // Helper: read Django's CSRF cookie so fetch() POSTs pass CSRF protection.
    function getCsrfToken() {
        const name = 'csrftoken=';
        const parts = document.cookie.split(';');
        for (let part of parts) {
            part = part.trim();
            if (part.startsWith(name)) return decodeURIComponent(part.substring(name.length));
        }
        // Fallback: pull it from a {% csrf_token %} input if one is on the page.
        const input = document.querySelector('input[name="csrfmiddlewaretoken"]');
        return input ? input.value : '';
    }

    // 1. Tab switching logic
    const tabButtons = document.querySelectorAll('.settings-tab-btn');
    const panels = document.querySelectorAll('.settings-panel');

    tabButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        tabButtons.forEach(b => b.classList.remove('active'));
        panels.forEach(p => p.classList.remove('active'));

        btn.classList.add('active');
        const targetPanel = document.getElementById(`panel-${btn.dataset.target}`);
        if (targetPanel) targetPanel.classList.add('active');
      });
    });

    // 2. Handle hash routing
    if (window.location.hash) {
      const hashName = window.location.hash.substring(1);
      const targetTab = document.getElementById(`tab-${hashName}`);
      if (targetTab) {
        targetTab.click();
      }
    }

    // 3. Inline theme toggle button
    const settingsThemeToggle = document.getElementById('settings-theme-toggle');
    const settingsThemeIcon = document.getElementById('settings-theme-icon');
    const htmlElement = document.documentElement;

    if (settingsThemeToggle) {
      settingsThemeToggle.addEventListener('click', () => {
        if (htmlElement.getAttribute('data-theme') === 'dark' || document.body.classList.contains('dark-mode')) {
          htmlElement.removeAttribute('data-theme');
          document.body.classList.remove('dark-mode');
          localStorage.setItem('theme', 'light');
          if (settingsThemeIcon) settingsThemeIcon.setAttribute('data-lucide', 'moon');
        } else {
          htmlElement.setAttribute('data-theme', 'dark');
          document.body.classList.add('dark-mode');
          localStorage.setItem('theme', 'dark');
          if (settingsThemeIcon) settingsThemeIcon.setAttribute('data-lucide', 'sun');
        }
        if (typeof lucide !== 'undefined') lucide.createIcons();
      });
    }

    // 4. Rate Us Modal Logic (Triggers if activity duration is under 30 minutes)
    const SESSION_KEY = 'learnhub_session_start';
    const RATED_KEY = 'learnhub_has_rated';

    if (!localStorage.getItem(RATED_KEY)) {
        let sessionStart = localStorage.getItem(SESSION_KEY);
        if (!sessionStart) {
            sessionStart = Date.now();
            localStorage.setItem(SESSION_KEY, sessionStart);
        }

        const elapsedTimeMinutes = (Date.now() - sessionStart) / (1000 * 60);

        if (elapsedTimeMinutes < 30) {
            setTimeout(() => {
                triggerRateUsModal();
            }, 4000);
        }
    }

    function submitRating(rating, comment) {
        // Posts the rating to the backend so it's actually saved to the DB,
        // via the same endpoint used by the standalone Rate Us page.
        return fetch('/settings/rate-us/submit/', {
            method: 'POST',
            headers: {
                'X-CSRFToken': getCsrfToken(),
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ rating, comment }),
        }).then(res => res.json());
    }

    function triggerRateUsModal() {
        if (typeof Swal === 'undefined') return;

        Swal.fire({
            title: '<span style="font-family: var(--font-heading); font-size: 1.4rem;">Enjoying LearnHub? 📚</span>',
            html: `
                <div class="swal2-rate-container">
                    <p style="font-size: 0.88rem; color: var(--ink-soft, #64748b); margin: 0;">
                        Please rate your learning experience using our books scale:
                    </p>

                    <div class="book-rating-group" id="swal-book-rating">
                        <button type="button" class="book-rating-item" data-value="1"><i data-lucide="book" style="width: 32px; height: 32px;"></i></button>
                        <button type="button" class="book-rating-item" data-value="2"><i data-lucide="book" style="width: 32px; height: 32px;"></i></button>
                        <button type="button" class="book-rating-item" data-value="3"><i data-lucide="book" style="width: 32px; height: 32px;"></i></button>
                        <button type="button" class="book-rating-item" data-value="4"><i data-lucide="book" style="width: 32px; height: 32px;"></i></button>
                        <button type="button" class="book-rating-item" data-value="5"><i data-lucide="book" style="width: 32px; height: 32px;"></i></button>
                    </div>
                    <input type="hidden" id="selected-book-rating" value="0">

                    <textarea id="swal-review-comment" class="swal2-comment-input" placeholder="Tell us what you love or how we can improve..."></textarea>
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'Submit Feedback',
            cancelButtonText: 'Maybe Later',
            buttonsStyling: false,
            customClass: {
                popup: 'clay-raised',
                confirmButton: 'clay-btn-primary',
                cancelButton: 'clay-btn-secondary'
            },
            didOpen: () => {
                if (typeof lucide !== 'undefined') {
                    lucide.createIcons();
                }

                const bookButtons = document.querySelectorAll('#swal-book-rating .book-rating-item');
                const ratingInput = document.getElementById('selected-book-rating');

                bookButtons.forEach((btn, index) => {
                    btn.addEventListener('mouseenter', () => highlightBooks(bookButtons, index + 1));
                    btn.addEventListener('click', () => {
                        const val = btn.getAttribute('data-value');
                        ratingInput.value = val;
                        highlightBooks(bookButtons, val);
                    });
                });

                const ratingGroup = document.getElementById('swal-book-rating');
                if (ratingGroup) {
                    ratingGroup.addEventListener('mouseleave', () => highlightBooks(bookButtons, ratingInput.value));
                }
            },
            preConfirm: () => {
                const rating = document.getElementById('selected-book-rating').value;
                const comment = document.getElementById('swal-review-comment').value;

                if (rating === "0") {
                    Swal.showValidationMessage('Please select at least 1 book rating!');
                    return false;
                }

                // Actually persist the rating to the database before closing.
                return submitRating(rating, comment)
                    .then(data => {
                        if (!data.ok) {
                            Swal.showValidationMessage(data.error || 'Something went wrong. Please try again.');
                            return false;
                        }
                        return { rating, comment };
                    })
                    .catch(() => {
                        Swal.showValidationMessage('Network error — please try again.');
                        return false;
                    });
            }
        }).then((result) => {
            if (result.isConfirmed) {
                localStorage.setItem(RATED_KEY, 'true');
                Swal.fire({
                    icon: 'success',
                    title: 'Thank you for your feedback! 🌟',
                    text: 'Your review helps us improve the LearnHub experience.',
                    timer: 2500,
                    showConfirmButton: false,
                    customClass: { popup: 'clay-raised' }
                });
            }
        });
    }

    // 5. Standalone Rate Us Form Page Rating Logic
    const inlineRatingGroup = document.getElementById('inline-book-rating');
    if (inlineRatingGroup) {
        const inlineButtons = inlineRatingGroup.querySelectorAll('.book-rating-item');
        const inlineInput = document.getElementById('inline-selected-rating');

        inlineButtons.forEach((btn, index) => {
            btn.addEventListener('mouseenter', () => highlightBooks(inlineButtons, index + 1));
            btn.addEventListener('click', () => {
                const val = btn.getAttribute('data-value');
                inlineInput.value = val;
                highlightBooks(inlineButtons, val);
            });
        });

        inlineRatingGroup.addEventListener('mouseleave', () => {
            highlightBooks(inlineButtons, inlineInput.value);
        });

        // NOTE: this form is left as a normal (non-AJAX) submit, since it
        // already POSTs to the Django view (SettingsRateUsPage), which
        // creates the Review row and redirects back with a message.
        // We just validate client-side before allowing the real submit.
        const standaloneForm = document.getElementById('standalone-rate-form');
        if (standaloneForm) {
            standaloneForm.addEventListener('submit', (e) => {
                if (inlineInput.value === "0") {
                    e.preventDefault();
                    if (typeof Swal !== 'undefined') {
                        Swal.fire({
                            icon: 'warning',
                            title: 'Rating Required',
                            text: 'Please select at least 1 book rating before submitting!',
                            confirmButtonColor: '#6366f1'
                        });
                    }
                    return;
                }
                localStorage.setItem(RATED_KEY, 'true');
                // Let the form submit normally to the server from here.
            });
        }
    }

    // Helper Function to Highlight Book Icons
    function highlightBooks(buttons, count) {
        buttons.forEach((b, i) => {
            if (i < count) {
                b.classList.add('active');
            } else {
                b.classList.remove('active');
            }
        });
    }
});