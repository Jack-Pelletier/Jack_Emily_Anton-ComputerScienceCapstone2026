// Rotating gallery on the home page. The card at `current` sits in the middle
// and the others are placed around it by how far they are from it.
(function () {
  const gallery = document.querySelector('.abstract-container');
  if (!gallery) return;

  const cards = Array.from(gallery.querySelectorAll('.project-link'));
  const prevButton = gallery.querySelector('.carousel-prev');
  const nextButton = gallery.querySelector('.carousel-next');
  let current = Math.floor(cards.length / 2);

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
  }
  function move(step) {
    current = (current + step + cards.length) % cards.length;
    render();
  }

  prevButton.addEventListener('click', () => move(-1));
  nextButton.addEventListener('click', () => move(1));

  // Clicking a side card brings it to the center. Clicking the center card opens it.
  cards.forEach((card, index) => {
    card.addEventListener('click', event => {
      if (index === current) return;
      event.preventDefault();
      current = index;
      render();
    });
  });

  gallery.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      move(1);
    }
  });

  render();
})();
