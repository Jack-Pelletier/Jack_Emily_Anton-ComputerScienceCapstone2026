(function () {
  const gallery = document.querySelector('.abstract-container');
  if (!gallery) return;

  const status = document.getElementById('featuredStatus');
  const prevButton = gallery.querySelector('.carousel-prev');
  const nextButton = gallery.querySelector('.carousel-next');
  let cards = [];
  let current = 0;

  function projectCard(project, index) {
    const link = document.createElement('a');
    link.className = 'project-link';
    link.href = '/Projects.html#project-' + encodeURIComponent(project.ProjectID);

    const box = document.createElement('div');
    box.className = 'abstract-box';
    const title = document.createElement('h2');
    title.id = 'featured-title-' + project.ProjectID;
    title.textContent = project.ProjectName;
    link.setAttribute('aria-labelledby', title.id);
    const description = document.createElement('p');
    description.textContent = project.ProjectDescription;
    const action = document.createElement('span');
    action.className = 'featured-action';
    action.textContent = 'View project →';
    box.append(title, description, action);
    link.append(box);

    // Select a side card first; the centered card opens its project.
    link.addEventListener('click', event => {
      if (index === current || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      current = index;
      render();
    });
    return link;
  }

  // Shortest signed distance from the center card, so the gallery wraps around
  function offsetFor(index) {
    let offset = index - current;
    const half = cards.length / 2;
    if (offset > half) offset -= cards.length;
    if (offset < -half) offset += cards.length;
    return offset;
  }

  function render() {
    cards.forEach((card, index) => {
      const offset = offsetFor(index);
      const distance = Math.abs(offset);
      const previous = Number(card.style.getPropertyValue('--offset'));
      const wrapped = card.style.getPropertyValue('--offset') !== '' && Math.abs(offset - previous) > 1;

      // A card that wraps to the other end fades in there instead of sliding across the front
      if (wrapped) {
        card.style.transition = 'none';
        card.style.opacity = '0';
      }

      card.style.setProperty('--offset', offset);
      card.style.setProperty('--abs', distance);
      card.dataset.abs = distance;
      card.tabIndex = distance === 0 ? 0 : -1;

      if (wrapped) {
        card.getBoundingClientRect();
        card.style.transition = '';
        card.style.opacity = '';
      }
    });
    status.textContent = cards.length > 1 ? `Project ${current + 1} of ${cards.length}` : '';
  }

  function move(step) {
    current = (current + step + cards.length) % cards.length;
    render();
  }

  prevButton.addEventListener('click', () => move(-1));
  nextButton.addEventListener('click', () => move(1));

  gallery.addEventListener('keydown', event => {
    if (cards.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const cardFocused = event.target.closest('.project-link');
    move(event.key === 'ArrowLeft' ? -1 : 1);
    if (cardFocused) cards[current].focus({ preventScroll: true });
  });

  async function loadProjects() {
    status.textContent = 'Loading featured projects…';
    try {
      const response = await fetch('/api/projects/featured');
      if (!response.ok) throw new Error('Featured projects unavailable');
      const projects = await response.json();
      if (projects.length === 0) {
        status.textContent = 'No projects have been published yet.';
        return;
      }
      cards = projects.map(projectCard);
      gallery.append(...cards);
      prevButton.hidden = cards.length < 2;
      nextButton.hidden = cards.length < 2;
      render();
      gallery.hidden = false;
    } catch {
      status.textContent = 'Featured projects could not be loaded. Please try again later.';
    }
  }

  loadProjects();
})();
