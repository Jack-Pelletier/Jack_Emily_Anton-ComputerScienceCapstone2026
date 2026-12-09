(() => {
  const header = document.querySelector('header');
  const intro = document.querySelector('.home-intro');
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');

  function measure() {
    const headerHeight = header.offsetHeight;
    document.documentElement.style.setProperty('--home-header-height', headerHeight + 'px');

    // Let tall content scroll normally on short screens and at larger text sizes.
    const canPin = motion.matches && headerHeight + intro.offsetHeight <= window.innerHeight + 1;
    intro.classList.toggle('can-pin', canPin);
  }

  // Tabbing back from the projects should uncover the focused hero link.
  intro.addEventListener('focusin', event => {
    if (intro.classList.contains('can-pin') && event.target.matches(':focus-visible')) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  });

  const observer = new ResizeObserver(measure);
  observer.observe(header);
  observer.observe(intro);
  window.addEventListener('resize', measure);
  motion.addEventListener('change', measure);
  measure();
})();
