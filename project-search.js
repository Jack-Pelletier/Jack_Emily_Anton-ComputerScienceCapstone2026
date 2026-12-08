const searchForm = document.querySelector('#projectSearchForm');
const searchInput = document.querySelector('#projectSearch');
const results = document.querySelector('#projectResults');
const statusMessage = document.querySelector('#projectsStatus');
let searchTimer;
let activeRequest;

function projectCard(project) {
  const card = document.createElement('article');
  card.className = 'project-card';
  card.id = 'project-' + project.ProjectID;
  card.tabIndex = -1;

  const title = document.createElement('h3');
  title.id = card.id + '-title';
  card.setAttribute('aria-labelledby', title.id);
  title.textContent = project.ProjectName;
  const description = document.createElement('p');
  description.textContent = project.ProjectDescription;
  card.append(title, description);

  if (project.Industry) {
    const industry = document.createElement('p');
    industry.textContent = 'Industry: ' + project.Industry;
    card.append(industry);
  }

  if (project.Keywords) {
    const keywords = document.createElement('p');
    keywords.textContent = 'Keywords: ' + project.Keywords;
    card.append(keywords);
  }

  if (project.PDFID) {
    const pdfLink = document.createElement('a');
    pdfLink.href = '/api/projects/' + encodeURIComponent(project.ProjectID) + '/pdf';
    pdfLink.textContent = 'View project PDF';
    pdfLink.target = '_blank';
    pdfLink.rel = 'noopener';
    card.append(pdfLink);
  }

  for (const person of project.Team || []) {
    const details = [person.name, person.email, person.phone].filter(Boolean);
    const line = document.createElement('p');
    line.className = 'team-line';
    line.append('Team member: ' + details.join(' | '));
    for (const [label, url] of [['LinkedIn', person.linkedin], ['GitHub', person.github]]) {
      if (!/^https?:\/\//i.test(url || '')) continue;
      const link = document.createElement('a');
      link.href = url;
      link.textContent = label;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      line.append(' | ', link);
    }
    card.append(line);
  }
  return card;
}

async function loadProjects(query, signal, targetId) {
  statusMessage.textContent = query ? 'Searching projects…' : 'Loading projects…';
  statusMessage.className = '';
  try {
    const response = await fetch('/api/projects?search=' + encodeURIComponent(query), { signal });
    const projects = await response.json().catch(() => {
      throw new Error('The server returned an unexpected response. Please try again.');
    });
    if (signal.aborted) return;
    if (!response.ok) throw new Error(projects.error || 'Projects could not be loaded.');

    const cards = document.createDocumentFragment();
    for (const project of projects) cards.append(projectCard(project));
    results.replaceChildren(cards);

    if (projects.length) {
      statusMessage.textContent = projects.length === 1 ? '1 project found.' : projects.length + ' projects found.';
    } else {
      statusMessage.textContent = query
        ? 'No projects match your search. Try fewer words.'
        : 'Capstone Street currently has no projects.';
    }
    if (targetId && document.activeElement === document.body) {
      document.getElementById(targetId)?.focus();
    }
  } catch (error) {
    if (signal.aborted) return;
    results.replaceChildren();
    statusMessage.textContent = error instanceof TypeError
      ? 'Could not reach the server. Please try searching again.'
      : error.message;
    statusMessage.className = 'status-error';
  }
}

function searchProjects(delay = 0, targetId) {
  clearTimeout(searchTimer);
  activeRequest?.abort();
  activeRequest = new AbortController();
  const { signal } = activeRequest;
  const query = searchInput.value.trim();

  if (delay && query) {
    searchTimer = setTimeout(() => loadProjects(query, signal), delay);
  } else {
    loadProjects(query, signal, targetId);
  }
}

searchInput.addEventListener('input', () => searchProjects(300));
searchForm.addEventListener('submit', event => {
  event.preventDefault();
  searchProjects();
});

const initialProject = /^#(project-[1-9]\d*)$/.exec(window.location.hash);
searchProjects(0, initialProject?.[1]);
