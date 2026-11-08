l/* ==========================================================================
   LearnHubWeb — Complete Script (_landingPage.js)
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  // Utility selectors
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  /* ------------------------------------------------------------------------
     1. DARK / LIGHT THEME TOGGLE
     ------------------------------------------------------------------------ */
  const THEME_KEY = 'learnhubweb-theme';
  const themeToggleBtn = $('.theme-toggle');

  const applyTheme = (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
    
    if (themeToggleBtn) {
      // Update Lucide icon dynamically based on active theme
      themeToggleBtn.innerHTML = theme === 'dark' 
        ? '<i data-lucide="sun"></i>' 
        : '<i data-lucide="moon"></i>';
      
      // Re-render Lucide icons for the injected dynamic element
      if (window.lucide) {
        lucide.createIcons();
      }
    }
  };

  // Check saved theme or fallback to system preference
  let savedTheme = localStorage.getItem(THEME_KEY);
  if (!savedTheme) {
    savedTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  applyTheme(savedTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
      const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
      
      applyTheme(nextTheme);
      localStorage.setItem(THEME_KEY, nextTheme);
    });
  }

  /* ------------------------------------------------------------------------
     2. MOBILE NAVIGATION HAMBURGER MENU
     ------------------------------------------------------------------------ */
  const hamburger = $('.hamburger');
  const navLinks = $('.nav-links');

  if (hamburger && navLinks) {
    hamburger.addEventListener('click', () => {
      const isExpanded = hamburger.getAttribute('aria-expanded') === 'true';
      hamburger.setAttribute('aria-expanded', !isExpanded);
      
      // Toggle visibility classes for mobile menu
      navLinks.classList.toggle('nav-links-mobile-open');
      hamburger.classList.toggle('is-active');
    });

    // Close menu when clicking link items
    $$('a', navLinks).forEach((link) => {
      link.addEventListener('click', () => {
        navLinks.classList.remove('nav-links-mobile-open');
        hamburger.classList.remove('is-active');
        hamburger.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /* ------------------------------------------------------------------------
     3. FAQ ACCORDION
     ------------------------------------------------------------------------ */
  const faqItems = $$('.faq-item');

  faqItems.forEach((item) => {
    const question = $('.faq-question', item);
    if (question) {
      question.addEventListener('click', () => {
        const isActive = item.classList.contains('active');

        // Optional: Close other accordion items when opening a new one
        faqItems.forEach((otherItem) => {
          if (otherItem !== item) {
            otherItem.classList.remove('active');
          }
        });

        // Toggle current item
        item.classList.toggle('active', !isActive);
      });
    }
  });

  /* ------------------------------------------------------------------------
     4. NAVBAR SCROLL STYLING & ACTIVE LINK TRACKING
     ------------------------------------------------------------------------ */
  const navbar = $('.navbar');
  const sections = $$('section[id]');

  window.addEventListener('scroll', () => {
    // Add shadow styling to navbar on scroll
    if (navbar) {
      if (window.scrollY > 20) {
        navbar.classList.add('navbar-scrolled');
      } else {
        navbar.classList.remove('navbar-scrolled');
      }
    }

    // ScrollSpy to highlight current section link in navbar
    const scrollY = window.pageYOffset;

    sections.forEach((current) => {
      const sectionHeight = current.offsetHeight;
      const sectionTop = current.offsetTop - 100;
      const sectionId = current.getAttribute('id');
      const targetLink = $(`.nav-links a[href*="${sectionId}"]`);

      if (targetLink) {
        if (scrollY > sectionTop && scrollY <= sectionTop + sectionHeight) {
          targetLink.classList.add('active');
        } else {
          targetLink.classList.remove('active');
        }
      }
    });
  });
});
