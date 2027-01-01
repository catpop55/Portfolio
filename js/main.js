/* ============================================================
   Catalin Pop — Portfolio interactions
   ============================================================ */
(() => {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  const isTouch = window.matchMedia('(hover: none), (pointer: coarse)').matches;

  /* ---------- Preloader ---------- */
  const preloader = $('#preloader');
  const countEl = $('.preloader__count');
  const barEl = $('.preloader__bar i');
  let progress = 0;
  let pageReady = false;
  let preloaderDone = false;

  function setProgress(value) {
    progress = Math.min(100, Math.max(progress, value));
    if (countEl) countEl.textContent = Math.round(progress) + '%';
    if (barEl) barEl.style.width = progress + '%';
  }

  const progressTimer = setInterval(() => {
    if (progress < 88) setProgress(progress + Math.random() * 9);
  }, 90);

  function finishPreloader() {
    if (preloaderDone) return;
    preloaderDone = true;
    clearInterval(progressTimer);
    setProgress(100);
    setTimeout(() => {
      preloader && preloader.classList.add('is-done');
      document.body.classList.add('is-loaded');
      window.dispatchEvent(new CustomEvent('portfolio:ready'));
      startReveals();
      animateCounters();
    }, 320);
    setTimeout(() => {
      document.body.classList.remove('is-locked');
      preloader && (preloader.style.display = 'none');
    }, 1400);
  }

  window.addEventListener('load', () => {
    pageReady = true;
    setTimeout(finishPreloader, 650);
  });

  document.body.classList.add('is-locked');
  setTimeout(() => {
    if (!pageReady) finishPreloader();
  }, 4200);

  /* ---------- Split text ---------- */
  $$('[data-split]').forEach((el) => {
    const text = el.textContent.trim();
    el.textContent = '';
    el.setAttribute('aria-hidden', 'true');
    text.split('').forEach((char, i) => {
      const span = document.createElement('span');
      span.className = 'char';
      span.style.setProperty('--i', i);
      span.textContent = char === ' ' ? '\u00A0' : char;
      el.appendChild(span);
    });
  });

  /* ---------- Reveal on scroll ---------- */
  let revealObserver = null;

  function startReveals() {
    const items = $$('[data-reveal]');
    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
    );

    items.forEach((el) => {
      const parent = el.parentElement;
      const siblings = parent ? $$('[data-reveal]', parent) : [];
      const index = Math.max(0, siblings.indexOf(el));
      el.style.setProperty('--d', Math.min(index * 65, 300) + 'ms');
      revealObserver.observe(el);
    });
  }

  /* ---------- Counters ---------- */
  function animateCounters() {
    $$('[data-count]').forEach((el) => {
      const target = Number(el.dataset.count) || 0;
      if (reduceMotion) {
        el.textContent = target;
        return;
      }
      const duration = 1400;
      const start = performance.now();
      function tick(now) {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased);
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  /* ---------- Nav ---------- */
  const nav = $('#nav');
  const burger = $('#burger');
  const mobileMenu = $('#mobileMenu');
  const progressBar = $('.scroll-progress');
  const sections = $$('section[id]');
  const navLinks = $$('[data-nav]');

  function onScroll() {
    const y = window.scrollY;
    nav && nav.classList.toggle('is-scrolled', y > 30);

    if (progressBar) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progressBar.style.transform = 'scaleX(' + (max > 0 ? y / max : 0) + ')';
    }

    let current = '';
    const marker = window.innerHeight * 0.42;
    sections.forEach((section) => {
      const rect = section.getBoundingClientRect();
      if (rect.top <= marker && rect.bottom > marker) current = section.id;
    });
    navLinks.forEach((link) => {
      link.classList.toggle(
        'is-active',
        link.getAttribute('href') === '#' + current,
      );
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function closeMenu() {
    if (!mobileMenu || !burger) return;
    mobileMenu.classList.remove('is-open');
    burger.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('is-locked');
  }

  if (burger && mobileMenu) {
    burger.addEventListener('click', () => {
      const open = !mobileMenu.classList.contains('is-open');
      mobileMenu.classList.toggle('is-open', open);
      burger.classList.toggle('is-open', open);
      burger.setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('is-locked', open);
    });
    $$('a', mobileMenu).forEach((link) =>
      link.addEventListener('click', closeMenu),
    );
  }

  /* ---------- Skills tabs ---------- */
  const skillTabs = $$('.skill-tab');
  const skillPanels = $$('.skill-panel');

  skillTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.skill;
      skillTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      skillPanels.forEach((panel) => {
        panel.classList.toggle('is-active', panel.dataset.panel === key);
      });
    });
  });

  /* ---------- Meters ---------- */
  const meters = $$('.meter');
  if (meters.length) {
    const meterObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const fill = $('.meter__bar i', entry.target);
          const level = Number(entry.target.dataset.level) || 0;
          if (fill) fill.style.width = level + '%';
          meterObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.4 },
    );
    meters.forEach((m) => meterObserver.observe(m));
  }

  /* ---------- Cursor ---------- */
  if (!isTouch) {
    const dot = $('.cursor-dot');
    const ring = $('.cursor-ring');
    let mx = window.innerWidth / 2;
    let my = window.innerHeight / 2;
    let rx = mx;
    let ry = my;

    window.addEventListener(
      'pointermove',
      (e) => {
        mx = e.clientX;
        my = e.clientY;
        document.body.classList.add('cursor-ready');
      },
      { passive: true },
    );

    function cursorLoop() {
      rx += (mx - rx) * 0.16;
      ry += (my - ry) * 0.16;
      if (dot)
        dot.style.transform =
          'translate(' + mx + 'px,' + my + 'px) translate(-50%,-50%)';
      if (ring)
        ring.style.transform =
          'translate(' + rx + 'px,' + ry + 'px) translate(-50%,-50%)';
      requestAnimationFrame(cursorLoop);
    }
    requestAnimationFrame(cursorLoop);

    const hoverables =
      'a, button, input, textarea, .skill-tab, .project, .timeline__card';
    document.addEventListener('pointerover', (e) => {
      if (e.target.closest(hoverables) && ring) ring.classList.add('is-hover');
    });
    document.addEventListener('pointerout', (e) => {
      if (e.target.closest(hoverables) && ring)
        ring.classList.remove('is-hover');
    });
  }

  /* ---------- Magnetic buttons ---------- */
  if (!isTouch && !reduceMotion) {
    $$('.magnetic').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left - rect.width / 2;
        const y = e.clientY - rect.top - rect.height / 2;
        el.style.transform = 'translate(' + x * 0.18 + 'px,' + y * 0.28 + 'px)';
      });
      el.addEventListener('pointerleave', () => {
        el.style.transform = '';
      });
    });
  }

  /* ---------- 3D tilt cards ---------- */
  if (!isTouch && !reduceMotion) {
    $$('[data-tilt]').forEach((el) => {
      const strength = el.classList.contains('project') ? 4 : 6;
      el.addEventListener('pointermove', (e) => {
        const rect = el.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        const rx = (0.5 - py) * strength;
        const ry = (px - 0.5) * strength;
        el.style.transform =
          'perspective(1000px) rotateX(' +
          rx +
          'deg) rotateY(' +
          ry +
          'deg) translateY(-6px)';
        if (el.classList.contains('project')) {
          el.style.setProperty('--mx', px * 100 + '%');
          el.style.setProperty('--my', py * 100 + '%');
        }
      });
      el.addEventListener('pointerleave', () => {
        el.style.transform = '';
      });
    });
  }

  /* ---------- Copy email ---------- */
  const copyBtn = $('#copyEmail');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const email = copyBtn.dataset.email;
      try {
        await navigator.clipboard.writeText(email);
      } catch (err) {
        const temp = document.createElement('textarea');
        temp.value = email;
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        try {
          document.execCommand('copy');
        } catch (e) {
          /* noop */
        }
        document.body.removeChild(temp);
      }
      const label = $('span', copyBtn);
      const original = label.textContent;
      label.textContent = '¡Copiado!';
      copyBtn.classList.add('is-copied');
      setTimeout(() => {
        label.textContent = original;
        copyBtn.classList.remove('is-copied');
      }, 2000);
    });
  }

  /* ---------- Contact form -> mailto ---------- */
  const form = $('#contactForm');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = form.elements.name.value.trim();
      const email = form.elements.email.value.trim();
      const message = form.elements.message.value.trim();
      const subject = encodeURIComponent(
        'Contacto portfolio — ' + (name || 'Nueva oportunidad'),
      );
      const body = encodeURIComponent(
        'Hola Catalin,\n\n' + message + '\n\n—\n' + name + '\n' + email,
      );
      window.location.href =
        'mailto:cata_18_55@hotmail.com?subject=' + subject + '&body=' + body;
    });
  }

  /* ---------- Misc ---------- */
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // Smooth close on escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });
})();
