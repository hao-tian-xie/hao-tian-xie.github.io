// script.js - Cargo-style SPA

const links = document.querySelectorAll('a[data-page]');
const content = document.getElementById('content');
const pageVersion = '58';
const languageStorageKey = 'site-language';
const routePages = new Set(['home', 'about', 'publications', 'misc']);
const publicationFilters = new Set(['selected', 'all', 'conference']);

let lastLoadedPage = null;
let applyPublicationFilter = null;
let activeLoadId = 0;
let pendingLoadIntent = null;
let setMobileMenuState = () => {};

function matchesPendingLoad(page, filter, language) {
  return pendingLoadIntent
    && pendingLoadIntent.page === page
    && pendingLoadIntent.filter === filter
    && pendingLoadIntent.language === language;
}

function parseRoute(hash = location.hash) {
  const raw = hash.replace(/^#/, '');
  const [pagePart, query = ''] = raw.split('?');
  const page = routePages.has(pagePart) ? pagePart : 'home';
  const params = new URLSearchParams(query);
  const requestedFilter = params.get('filter');
  const filter = publicationFilters.has(requestedFilter) ? requestedFilter : 'selected';
  return { page, filter };
}

function buildRouteHash(page, filter = 'selected') {
  const safePage = routePages.has(page) ? page : 'home';
  if (safePage === 'home') return '#';
  if (safePage === 'publications' && filter !== 'selected') {
    return `#publications?filter=${filter}`;
  }
  return `#${safePage}`;
}

function pushRouteState(newHash, state) {
  if (window.history?.pushState) {
    window.history.pushState(state, '', newHash);
  } else {
    location.hash = newHash;
  }
}

const uiText = {
  en: {
    skip: 'Skip to content',
    menu: 'Menu',
    close: 'Close',
    email: 'Email',
    scholar: 'Google Scholar',
    linkedin: 'LinkedIn',
    'nav-about': 'About Me',
    'nav-publications': 'Publications',
    'nav-misc': 'Misc.',
    language: 'Eng / 中',
    switchLanguage: 'Switch to Chinese',
    top: 'Top',
    'easter-egg': 'Operations Research & Complex Systems',
    imagePreview: 'Image preview',
    closeImage: 'Close image preview',
    citeLabel: 'Copy APA citation',
    citeCopied: 'Citation copied',
    citeFailed: 'Unable to copy citation',
    citeCopiedLabel: '[copied]',
    citeFailedLabel: '[copy failed]',
    loadError: 'Error loading page. Please try again.'
  },
  zh: {
    skip: '跳转到主要内容',
    menu: '菜单',
    close: '关闭',
    email: '电子邮件',
    scholar: '谷歌学术',
    linkedin: '领英',
    'nav-about': '关于我',
    'nav-publications': '学术出版物列表',
    'nav-misc': '其他',
    language: 'Eng / 中',
    switchLanguage: '切换至英文',
    top: '回到顶部',
    'easter-egg': '运筹学与复杂系统',
    imagePreview: '图片预览',
    closeImage: '关闭图片预览',
    citeLabel: '复制 APA 引用',
    citeCopied: '引用已复制',
    citeFailed: '复制引用失败',
    citeCopiedLabel: '[已复制]',
    citeFailedLabel: '[复制失败]',
    loadError: '页面加载失败，请稍后重试。'
  }
};

let currentLanguage = 'en';
try {
  currentLanguage = localStorage.getItem(languageStorageKey) === 'zh' ? 'zh' : 'en';
} catch {
  currentLanguage = 'en';
}

function updateMenuButtonLabel() {
  const menuButton = document.getElementById('menu-toggle');
  if (!menuButton) return;
  const text = uiText[currentLanguage];
  const isOpen = menuButton.getAttribute('aria-expanded') === 'true';
  menuButton.textContent = isOpen ? text.close : text.menu;
  menuButton.setAttribute('aria-label', isOpen ? text.close : text.menu);
}

function updateInterfaceText() {
  const text = uiText[currentLanguage];
  document.querySelectorAll('[data-i18n]').forEach(element => {
    const translation = text[element.dataset.i18n];
    if (translation) element.textContent = translation;
  });

  document.querySelectorAll('.language-toggle').forEach(languageToggle => {
    languageToggle.textContent = text.language;
    languageToggle.setAttribute('aria-label', text.switchLanguage);
  });

  const modal = document.getElementById('image-modal');
  if (modal) modal.setAttribute('aria-label', text.imagePreview);

  const modalClose = document.getElementById('modal-close');
  if (modalClose) modalClose.setAttribute('aria-label', text.closeImage);

  updateMenuButtonLabel();
}

function setLanguage(language) {
  const nextLanguage = language === 'zh' ? 'zh' : 'en';
  if (nextLanguage === currentLanguage) return;

  currentLanguage = nextLanguage;
  try {
    localStorage.setItem(languageStorageKey, currentLanguage);
  } catch {
    // The site still works when storage is unavailable.
  }

  document.documentElement.lang = currentLanguage === 'zh' ? 'zh-CN' : 'en';
  updateInterfaceText();

  const route = parseRoute();
  setActiveLink(route.page);
  loadPage(route.page, route.filter);
}

function setActiveLink(page) {
  links.forEach(link => {
    const isActive = link.dataset.page === page;
    link.classList.toggle('active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}

function focusLoadedContent() {
  const focusTarget = content.querySelector('h3') || content;
  focusTarget.setAttribute('tabindex', '-1');
  focusTarget.focus({ preventScroll: true });
}

function extractPageFragment(pageDocument) {
  const match = pageDocument.match(/<main\b(?=[^>]*\bdata-spa-fragment\b)[^>]*>([\s\S]*?)<\/main>/i);
  if (!match) return pageDocument;
  return match[1]
    .replace(/\sdata-spa-role=(["'])([^"']*)\1/gi, ' role="$2"')
    .replace(/\sdata-spa-aria-labelledby=(["'])([^"']*)\1/gi, ' aria-labelledby="$2"');
}

const pageMetadata = {
  en: {
    home: {
      title: 'Haotian Xie | Operations Research & Complex Systems',
      description: 'Academic homepage of Haotian Xie, a Research Associate at The Hong Kong Polytechnic University working on operations research, complex systems, logistics, and supply chains.'
    },
    about: {
      title: 'About | Haotian Xie',
      description: 'About Haotian Xie, a Research Associate in the Department of Industrial and Systems Engineering at The Hong Kong Polytechnic University.'
    },
    publications: {
      title: 'Publications | Haotian Xie',
      description: 'Publications by Haotian Xie in operations research, complex systems, logistics, and supply chains.'
    },
    misc: {
      title: 'Miscellaneous | Haotian Xie',
      description: 'Honors, awards, academic service, and peer-review activities for Haotian Xie.'
    }
  },
  zh: {
    home: {
      title: '谢昊天 | 运筹学与复杂系统',
      description: '谢昊天的学术主页：香港理工大学研究助理，研究运筹学、复杂系统、物流与供应链。'
    },
    about: {
      title: '关于我 | 谢昊天',
      description: '了解香港理工大学工业及系统工程学系研究助理谢昊天。'
    },
    publications: {
      title: '学术出版物列表 | 谢昊天',
      description: '谢昊天在运筹学、复杂系统、物流与供应链领域的学术出版物。'
    },
    misc: {
      title: '其他 | 谢昊天',
      description: '谢昊天的荣誉与奖项、学术服务及同行评审经历。'
    }
  }
};

function updatePageMetadata(page, language) {
  const metadata = pageMetadata[language]?.[page] || pageMetadata.en.home;
  document.title = metadata.title;
  [
    'meta[name="description"]',
    'meta[property="og:description"]',
    'meta[name="twitter:description"]'
  ].forEach(selector => {
    const element = document.querySelector(selector);
    if (element) element.setAttribute('content', metadata.description);
  });
  [
    'meta[property="og:title"]',
    'meta[name="twitter:title"]'
  ].forEach(selector => {
    const element = document.querySelector(selector);
    if (element) element.setAttribute('content', metadata.title);
  });
}

async function loadPage(page, filter = 'selected') {
  const loadId = ++activeLoadId;
  const language = currentLanguage;
  pendingLoadIntent = { page, filter, language };
  try {
    const pageRoot = language === 'zh' ? 'pages/zh' : 'pages';
    const pageSources = page === 'home'
      ? [`${pageRoot}/home.html?v=${pageVersion}`, `${pageRoot}/about.html?v=${pageVersion}`, `${pageRoot}/selected-publications.html?v=${pageVersion}`]
      : [`${pageRoot}/${page}.html?v=${pageVersion}`];
    const responses = await Promise.all(pageSources.map(source => fetch(source)));
    if (loadId !== activeLoadId) return;
    const failedResponse = responses.find(response => !response.ok);
    if (failedResponse) throw new Error(`HTTP error! status: ${failedResponse.status}`);
    const htmlParts = await Promise.all(responses.map(response => response.text()));
    if (loadId !== activeLoadId) return;
    const html = htmlParts.map(extractPageFragment).join('\n');

    // Animate out
    document.body.classList.toggle('page-home', page === 'home');
    content.classList.add('fading-out');
    await new Promise(r => setTimeout(r, 150));
    if (loadId !== activeLoadId) return;

    // Swap content
    content.innerHTML = html;
    lastLoadedPage = page;
    pendingLoadIntent = null;
    applyPublicationFilter = null;
    window.scrollTo(0, 0);
    updateTopButtonVisibility();

    // Publications year grouping
    if (page === 'publications' || page === 'home') {
      groupPublicationsByYear();
    }

    if (page === 'publications') {
      initPubTabs(filter);
    }

    if (page === 'home') initGallery();

    // Make pub-images keyboard accessible
    content.querySelectorAll('.pub-image').forEach(img => {
      img.setAttribute('tabindex', '0');
      img.setAttribute('role', 'button');
    });

    // Make home gallery images keyboard accessible
    content.querySelectorAll('.gallery-slide img').forEach(img => {
      img.setAttribute('tabindex', '0');
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', 'Open image preview');
    });

    content.querySelectorAll('img').forEach(img => {
      img.addEventListener('load', scheduleTopButtonUpdate, { once: true });
    });

    // Update title and sharing metadata after the current route has rendered.
    if (loadId !== activeLoadId) return;
    updatePageMetadata(page, language);
    focusLoadedContent();

    // Animate in
    content.classList.remove('fading-out');
    content.classList.add('fading-in');
    setTimeout(() => {
      if (loadId !== activeLoadId) return;
      content.classList.remove('fading-in');
      initScrollReveal();
    }, 400);

  } catch (error) {
    if (loadId !== activeLoadId) return;
    pendingLoadIntent = null;
    applyPublicationFilter = null;
    console.error('Error loading page:', error);
    document.body.classList.toggle('page-home', page === 'home');
    content.classList.remove('fading-out');
    content.classList.remove('fading-in');
    content.innerHTML = `<p role="alert">${uiText[language].loadError}</p>`;
    content.focus({ preventScroll: true });
    updateTopButtonVisibility();
  }
}

function groupPublicationList(container) {
  const pubs = Array.from(container.children)
    .filter(child => child.classList.contains('publication'));
  if (!pubs.length) return;

  const placeholder = document.createElement('div');
  container.insertBefore(placeholder, pubs[0]);

  let currentSection = null;
  let currentContent = null;
  let lastYear = null;

  pubs.forEach(pub => {
    let year = pub.dataset.year || pub.getAttribute('data-year');
    if (!year) {
      const text = pub.textContent || '';
      const match = text.match(/(19|20)\d{2}/);
      if (match) year = match[0];
    }
    if (!year) year = lastYear;
    if (!year) year = '';

    if (year !== lastYear || !currentSection) {
      currentSection = document.createElement('div');
      currentSection.className = 'year-section';

      const label = document.createElement('div');
      label.className = 'year-label';
      label.textContent = year;

      currentContent = document.createElement('div');
      currentContent.className = 'year-content';

      currentSection.appendChild(label);
      currentSection.appendChild(currentContent);
      container.insertBefore(currentSection, placeholder);

      lastYear = year;
    }

    currentContent.appendChild(pub);
  });

  container.removeChild(placeholder);
}

function groupPublicationsByYear() {
  const publicationLists = Array.from(content.querySelectorAll('[data-publication-list]'));
  if (publicationLists.length) {
    publicationLists.forEach(groupPublicationList);
    return;
  }

  const firstPublication = content.querySelector('.publication');
  if (firstPublication) groupPublicationList(firstPublication.parentNode);
}

let galleryTimer = null;
let galleryResetTimer = null;
function initGallery() {
  if (galleryTimer) { clearInterval(galleryTimer); galleryTimer = null; }
  if (galleryResetTimer) { clearTimeout(galleryResetTimer); galleryResetTimer = null; }
  const gallery = content.querySelector('.home-gallery');
  if (!gallery) return;

  const track = gallery.querySelector('.gallery-track');
  const caption = gallery.querySelector('.gallery-caption');
  if (!track) return;

  track.querySelectorAll('.gallery-slide[data-clone="true"]').forEach(slide => slide.remove());
  const slides = Array.from(track.querySelectorAll('.gallery-slide'));
  if (!slides.length) return;

  const firstClone = slides[0].cloneNode(true);
  firstClone.dataset.clone = 'true';
  firstClone.setAttribute('aria-hidden', 'true');
  track.appendChild(firstClone);

  const interval = parseInt(gallery.dataset.interval, 10) || 5000;
  const transitionMs = 600;
  const realCount = slides.length;
  let idx = 0;
  let isResetting = false;

  function show(i, animate = true) {
    idx = i;
    track.style.transition = animate ? '' : 'none';
    track.style.transform = `translateX(-${idx * 100}%)`;
    const realIdx = idx % realCount;
    if (caption) caption.innerHTML = slides[realIdx].dataset.caption || '';
    slides.forEach((slide, slideIdx) => {
      slide.setAttribute('aria-hidden', slideIdx === realIdx ? 'false' : 'true');
    });
    if (!animate) {
      void track.offsetWidth;
      track.style.transition = '';
    }
  }

  show(0);
  if (slides.length < 2) return;

  galleryTimer = setInterval(() => {
    if (isResetting) return;

    const nextIdx = idx + 1;
    if (nextIdx >= realCount) {
      isResetting = true;
      show(realCount);
      galleryResetTimer = setTimeout(() => {
        show(0, false);
        isResetting = false;
      }, transitionMs + 30);
      return;
    }
    show(nextIdx);
  }, interval);
}

function initPubTabs(initialFilter = 'selected') {
  const tabs = Array.from(content.querySelectorAll('.pub-tab'));
  const resultsPanel = content.querySelector('#publication-results');
  if (!tabs.length) return;

  function applyFilter(filter) {
    const pubs = content.querySelectorAll('.publication');
    pubs.forEach(pub => {
      const isSelected = pub.dataset.selected === 'true';
      const publicationList = pub.closest('[data-publication-list]');
      const isConference = publicationList?.dataset.publicationList === 'conference';
      const isVisible = filter === 'conference'
        ? isConference
        : !isConference && (filter === 'all' || isSelected);
      pub.style.display = isVisible ? '' : 'none';
      pub.classList.remove('pub-last-visible');
    });

    content.querySelectorAll('[data-publication-list]').forEach(publicationList => {
      const hasVisiblePublication = Array.from(publicationList.querySelectorAll('.publication'))
        .some(pub => pub.style.display !== 'none');
      publicationList.style.display = hasVisiblePublication ? '' : 'none';
    });

    let firstVisibleSection = null;
    content.querySelectorAll('.year-section').forEach(section => {
      section.classList.remove('year-first-visible');
      const visiblePubs = Array.from(section.querySelectorAll('.publication'))
        .filter(p => p.style.display !== 'none');
      if (visiblePubs.length) {
        section.style.display = '';
        visiblePubs[visiblePubs.length - 1].classList.add('pub-last-visible');
        if (!firstVisibleSection) firstVisibleSection = section;
      } else {
        section.style.display = 'none';
      }
    });
    if (firstVisibleSection) firstVisibleSection.classList.add('year-first-visible');
  }

  function selectFilter(filter, { updateRoute = true } = {}) {
    const nextFilter = publicationFilters.has(filter) ? filter : 'selected';
    tabs.forEach(tab => {
      const isActive = tab.dataset.filter === nextFilter;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
      tab.tabIndex = isActive ? 0 : -1;
    });
    const activeTab = tabs.find(tab => tab.dataset.filter === nextFilter);
    if (resultsPanel && activeTab) resultsPanel.setAttribute('aria-labelledby', activeTab.id);
    applyFilter(nextFilter);

    if (updateRoute) {
      const newHash = buildRouteHash('publications', nextFilter);
      if (location.hash !== newHash) {
        pushRouteState(newHash, { page: 'publications', filter: nextFilter });
      }
      if (pendingLoadIntent) handleRoute();
    }
  }

  applyPublicationFilter = selectFilter;

  function selectAndFocus(index) {
    const tab = tabs[(index + tabs.length) % tabs.length];
    tab.focus();
    selectFilter(tab.dataset.filter);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      tab.focus();
      selectFilter(tab.dataset.filter);
    });
    tab.addEventListener('keydown', event => {
      let nextIndex;
      switch (event.key) {
        case 'ArrowRight':
          nextIndex = index + 1;
          break;
        case 'ArrowLeft':
          nextIndex = index - 1;
          break;
        case 'Home':
          nextIndex = 0;
          break;
        case 'End':
          nextIndex = tabs.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      selectAndFocus(nextIndex);
    });
  });

  selectFilter(initialFilter, { updateRoute: false });
}

// Scroll reveal - Cargo-style scale-in
function initScrollReveal() {
  const targets = content.querySelectorAll('.year-section, .publication');
  if (!targets.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.05, rootMargin: '0px 0px -40px 0px' });

  targets.forEach(el => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight) return;
    el.classList.add('scroll-reveal');
    observer.observe(el);
  });
}

function handleRoute() {
  const route = parseRoute();
  setActiveLink(route.page);

  if (route.page === lastLoadedPage) {
    if (pendingLoadIntent && !matchesPendingLoad(route.page, route.filter, currentLanguage)) {
      const reloadCurrentRoute = pendingLoadIntent.page === route.page;
      activeLoadId++;
      pendingLoadIntent = null;
      document.body.classList.toggle('page-home', route.page === 'home');
      content.classList.remove('fading-out');
      content.classList.remove('fading-in');

      if (reloadCurrentRoute) {
        if (route.page === 'publications' && applyPublicationFilter) {
          applyPublicationFilter(route.filter, { updateRoute: false });
        }
        loadPage(route.page, route.filter);
        return;
      }
    }

    if (route.page === 'publications' && applyPublicationFilter) {
      applyPublicationFilter(route.filter, { updateRoute: false });
    }
    return;
  }

  loadPage(route.page, route.filter);
}

function navigateTo(page) {
  const newHash = buildRouteHash(page);
  if (location.hash !== newHash) {
    pushRouteState(newHash, { page, filter: 'selected' });
  }
  handleRoute();
}

// Navigation clicks
links.forEach(link => {
  link.addEventListener('click', e => {
    e.preventDefault();
    const page = link.dataset.page;
    if (page) navigateTo(page);
  });
});

// Hash and history navigation
window.addEventListener('hashchange', handleRoute);
window.addEventListener('popstate', handleRoute);

let imageModalOpen = false;
let easterEggOpen = false;
let mobileMenuOpen = false;
const focusableSelector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function syncMenuBackgroundInert() {
  const shouldInert = imageModalOpen || easterEggOpen ||
    (mobileMenuOpen && window.matchMedia('(max-width: 768px)').matches);
  [
    document.querySelector('.skip-link'),
    document.querySelector('.mobile-header-name'),
    document.querySelector('main'),
    document.querySelector('.mobile-footer')
  ].forEach(element => {
    if (element) element.inert = shouldInert;
  });
}

function syncPageShellInert() {
  const shouldInert = imageModalOpen || easterEggOpen;
  Array.from(document.body.children)
    .filter(element => !element.matches('#image-modal, #easter-egg-overlay') && element.tagName !== 'SCRIPT')
    .forEach(element => {
      element.inert = shouldInert;
    });
  syncMenuBackgroundInert();
}

function trapFocus(container, e) {
  if (e.key !== 'Tab') return;
  const focusable = Array.from(container.querySelectorAll(focusableSelector));
  if (!focusable.length) {
    e.preventDefault();
    container.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

// Lightbox Modal
(function initLightbox() {
  const modal = document.getElementById('image-modal');
  const modalImg = document.getElementById('modal-img');
  const closeBtn = document.getElementById('modal-close');
  if (!modal || !modalImg || !closeBtn) return;

  let lastFocused = null;
  let previousBodyOverflow = '';

  function openModal(img) {
    if (easterEggOpen) return;
    lastFocused = img;
    previousBodyOverflow = document.body.style.overflow;
    imageModalOpen = true;
    modal.hidden = false;
    modal.classList.add('active');
    modalImg.src = img.src;
    modalImg.alt = img.alt || uiText[currentLanguage].imagePreview;
    document.body.style.overflow = 'hidden';
    syncPageShellInert();
    closeBtn.focus();
  }

  function closeModal() {
    if (modal.hidden) return;
    modal.classList.remove('active');
    modal.hidden = true;
    document.body.style.overflow = previousBodyOverflow;
    imageModalOpen = false;
    syncPageShellInert();
    if (lastFocused) lastFocused.focus();
    lastFocused = null;
  }

  document.addEventListener('click', e => {
    if (e.target.matches('.pub-image, .gallery-slide img')) openModal(e.target);
  });

  document.addEventListener('keydown', e => {
    if (e.target.matches('.pub-image, .gallery-slide img') && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openModal(e.target);
    }
  });

  modal.addEventListener('click', e => {
    if (e.target === modal) closeModal();
  });
  modal.addEventListener('keydown', e => trapFocus(modal, e));
  closeBtn.addEventListener('click', closeModal);

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !modal.hidden) {
      e.preventDefault();
      closeModal();
    }
  });
})();

// Copy publication citations
async function copyCitation(button) {
  const citation = button.dataset.citation;
  if (!citation) return;

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(citation);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = citation;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      if (!copied) throw new Error('Clipboard copy was rejected');
    }

    button.textContent = uiText[currentLanguage].citeCopiedLabel;
    button.setAttribute('aria-label', uiText[currentLanguage].citeCopied);
  } catch (error) {
    console.error('Error copying citation:', error);
    button.textContent = uiText[currentLanguage].citeFailedLabel;
    button.setAttribute('aria-label', uiText[currentLanguage].citeFailed);
  }

  clearTimeout(button.citeResetTimer);
  button.citeResetTimer = setTimeout(() => {
    button.textContent = '[Cite (APA)]';
    button.setAttribute('aria-label', uiText[currentLanguage].citeLabel);
  }, 1500);
}

document.addEventListener('click', event => {
  const citeButton = event.target.closest('.cite-link');
  if (!citeButton) return;
  event.preventDefault();
  copyCitation(citeButton);
});

// Mobile menu toggle
(function initMobileMenu() {
  const btn = document.getElementById('menu-toggle');
  const sidebar = document.querySelector('.sidebar');
  if (!btn || !sidebar) return;

  function setMenuState(open, { restoreFocus = false, focusFirst = true } = {}) {
    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    const shouldOpen = isMobile && open;
    sidebar.classList.toggle('menu-open', shouldOpen);
    sidebar.inert = isMobile && !shouldOpen;
    mobileMenuOpen = shouldOpen;
    syncMenuBackgroundInert();
    sidebar.setAttribute('aria-hidden', String(sidebar.inert));
    btn.setAttribute('aria-expanded', String(shouldOpen));
    updateMenuButtonLabel();
    if (shouldOpen && focusFirst) sidebar.querySelector('a[data-page]')?.focus();
    if (restoreFocus) btn.focus();
  }

  function trapMenuFocus(e) {
    if (e.key !== 'Tab' || !mobileMenuOpen) return;
    const focusable = [btn, ...sidebar.querySelectorAll(focusableSelector)]
      .filter(element => element.getClientRects().length > 0);
    if (!focusable.length) return;

    const currentIndex = focusable.indexOf(document.activeElement);
    if (currentIndex === -1) {
      e.preventDefault();
      focusable[0].focus();
    } else if (e.shiftKey && currentIndex === 0) {
      e.preventDefault();
      focusable[focusable.length - 1].focus();
    } else if (!e.shiftKey && currentIndex === focusable.length - 1) {
      e.preventDefault();
      focusable[0].focus();
    }
  }

  setMobileMenuState = setMenuState;

  btn.addEventListener('click', () => {
    setMenuState(!sidebar.classList.contains('menu-open'));
  });

  // Close menu when a nav link is clicked
  sidebar.addEventListener('click', e => {
    if (e.target.matches('a[data-page]') || e.target.closest('a[data-page]')) {
      setMenuState(false, { focusFirst: false });
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && sidebar.classList.contains('menu-open')) {
      e.preventDefault();
      setMenuState(false, { restoreFocus: true });
    }
  });
  document.addEventListener('keydown', trapMenuFocus);

  window.addEventListener('resize', () => {
    setMenuState(sidebar.classList.contains('menu-open'), { focusFirst: false });
  });

  setMenuState(false, { focusFirst: false });
})();

// Language switcher
(function initLanguageSwitcher() {
  const sidebar = document.querySelector('.sidebar');
  const menuToggle = document.getElementById('menu-toggle');
  const toggles = document.querySelectorAll('.language-toggle');
  if (!toggles.length) return;

  toggles.forEach(toggle => {
    toggle.addEventListener('click', () => {
      setLanguage(currentLanguage === 'en' ? 'zh' : 'en');

      if (sidebar?.classList.contains('menu-open') && menuToggle) {
        setMobileMenuState(false, { restoreFocus: true });
      }
    });
  });
})();

// Conditional top control
let topButtonFrame = null;

function updateTopButtonVisibility() {
  const button = document.querySelector('#btn-top');
  if (!button) return;

  const pageCanScroll = document.documentElement.scrollHeight > window.innerHeight + 1;
  const shouldShow = pageCanScroll && window.scrollY > 160;
  button.hidden = !shouldShow;
}

function scheduleTopButtonUpdate() {
  if (topButtonFrame !== null) return;
  topButtonFrame = window.requestAnimationFrame(() => {
    topButtonFrame = null;
    updateTopButtonVisibility();
  });
}

window.addEventListener('scroll', scheduleTopButtonUpdate, { passive: true });
window.addEventListener('resize', scheduleTopButtonUpdate);
window.addEventListener('load', scheduleTopButtonUpdate);

(function initTopControl() {
  const btn = document.querySelector('#btn-top');
  if (!btn) return;
  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  updateTopButtonVisibility();
})();

// Initial load
const initialRoute = parseRoute();
document.documentElement.lang = currentLanguage === 'zh' ? 'zh-CN' : 'en';
updateInterfaceText();
setActiveLink(initialRoute.page);
loadPage(initialRoute.page, initialRoute.filter);

// Easter egg
(function initEasterEgg() {
  const trigger = document.getElementById('easter-egg');
  const overlay = document.getElementById('easter-egg-overlay');
  const closeBtn = document.getElementById('easter-egg-close');
  if (!trigger || !overlay || !closeBtn) return;

  function openOverlay() {
    if (imageModalOpen) return;
    easterEggOpen = true;
    overlay.hidden = false;
    overlay.setAttribute('aria-hidden', 'false');
    overlay.classList.add('active');
    syncPageShellInert();
    closeBtn.focus();
  }

  function closeOverlay() {
    if (overlay.hidden) return;
    overlay.classList.remove('active');
    overlay.hidden = true;
    overlay.setAttribute('aria-hidden', 'true');
    easterEggOpen = false;
    syncPageShellInert();
    trigger.focus();
  }

  trigger.addEventListener('click', openOverlay);
  overlay.addEventListener('click', e => {
    if (e.target !== closeBtn) closeOverlay();
  });
  closeBtn.addEventListener('click', closeOverlay);
  overlay.addEventListener('keydown', e => trapFocus(overlay, e));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !overlay.hidden) {
      e.preventDefault();
      closeOverlay();
    }
  });
})();
