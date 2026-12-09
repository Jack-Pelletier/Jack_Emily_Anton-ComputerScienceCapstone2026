(function () {
  const gallery = document.querySelector('.abstract-container');
  if (!gallery) return;

  const status = document.getElementById('featuredStatus');
  const title = document.getElementById('featuredTitle');
  const description = document.getElementById('featuredAbstract');
  const link = document.getElementById('featuredLink');
  const controls = gallery.querySelector('.carousel-controls');
  const position = document.getElementById('featuredPosition');
  let projects = [];
  let current = 0;

  function showProject() {
    const project = projects[current];
    title.textContent = project.ProjectName;
    description.textContent = project.ProjectDescription;
    link.href = '/Projects.html#project-' + encodeURIComponent(project.ProjectID);
    link.setAttribute('aria-label', 'View project: ' + project.ProjectName);
    position.textContent = (current + 1) + ' of ' + projects.length;
  }

  function move(step) {
    current = (current + step + projects.length) % projects.length;
    showProject();
  }

  gallery.querySelector('.carousel-prev').addEventListener('click', () => move(-1));
  gallery.querySelector('.carousel-next').addEventListener('click', () => move(1));

  gallery.addEventListener('keydown', event => {
    if (projects.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });

  async function loadProjects() {
    status.textContent = 'Loading featured projects…';
    try {
      const response = await fetch('/api/projects/featured');
      if (!response.ok) throw new Error('Featured projects unavailable');
      projects = await response.json();
      if (projects.length === 0) {
        status.textContent = 'No projects have been published yet.';
        return;
      }

      showProject();
      controls.hidden = projects.length < 2;
      status.textContent = '';
      gallery.hidden = false;
    } catch {
      status.textContent = 'Featured projects could not be loaded. Please try again later.';
    }
  }

  loadProjects();
})();
