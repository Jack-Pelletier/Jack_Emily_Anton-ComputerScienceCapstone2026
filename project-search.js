const searchForm = document.querySelector('#projectSearchForm');
const searchInput = document.querySelector('#projectSearch');
const results = document.querySelector('#projectResults');
const statusMessage = document.querySelector('#projectsStatus');
let searchTimer;
let activeRequest;

function projectTeam(people) {
  const list = document.createElement('ul');
  list.className = 'project-team';
  for (const person of people) {
    const line = document.createElement('li');
    for (const value of [person.name, person.email, person.phone].filter(Boolean)) {
      const field = document.createElement('span');
      field.textContent = value;
      line.append(field);
    }
    for (const [label, url] of [['LinkedIn', person.linkedin], ['GitHub', person.github]]) {
      if (!/^https?:\/\//i.test(url || '')) continue;
      const link = document.createElement('a');
      link.href = url;
      link.textContent = label;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      line.append(link);
    }
    list.append(line);
  }
  return list;
}

function projectCard(project) {
  const card = document.createElement('article');
  card.className = 'project-card';
  card.id = 'project-' + project.ProjectID;
  card.tabIndex = -1;

  if (project.Industry) {
    const industry = document.createElement('p');
    industry.className = 'project-industry';
    industry.textContent = project.Industry;
    card.append(industry);
  }

  const title = document.createElement('h2');
  title.id = card.id + '-title';
  title.textContent = project.ProjectName || 'Untitled project';
  card.setAttribute('aria-labelledby', title.id);
  const preview = document.createElement('p');
  preview.className = 'project-preview';
  const excerpt = (project.ProjectDescription || '').replace(/\s+/g, ' ').trim();
  preview.textContent = excerpt.length > 200
    ? excerpt.slice(0, 200).replace(/\s+\S*$/, '') + '…'
    : excerpt;
  card.append(title);
  if (excerpt) card.append(preview);

  if (project.PDFID) {
    const pdfLink = document.createElement('a');
    pdfLink.className = 'project-pdf';
    pdfLink.href = '/api/projects/' + encodeURIComponent(project.ProjectID) + '/pdf';
    pdfLink.textContent = 'View PDF';
    pdfLink.setAttribute('aria-label', 'View PDF for ' + title.textContent + ' (opens in a new tab)');
    pdfLink.target = '_blank';
    pdfLink.rel = 'noopener';
    card.append(pdfLink);
  }

  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Project details';
  const abstract = document.createElement('p');
  abstract.className = 'project-abstract';
  abstract.textContent = project.ProjectDescription;
  details.append(summary, abstract);

  if (project.Keywords) {
    const keywordsTitle = document.createElement('h3');
    keywordsTitle.textContent = 'Keywords';
    const keywords = document.createElement('p');
    keywords.textContent = project.Keywords;
    details.append(keywordsTitle, keywords);
  }

  if (project.Team?.length) {
    const teamTitle = document.createElement('h3');
    teamTitle.textContent = 'Project team';
    details.append(teamTitle, projectTeam(project.Team));
  }
  if (excerpt || project.Keywords || project.Team?.length) card.append(details);
  return card;
}

function showLinkedProject(target) {
  const disclosure = target.querySelector('details');
  if (disclosure) disclosure.open = true;
  if (document.activeElement === document.body) target.focus();
}

function linkedProjectId() {
  return /^#(project-[1-9]\d*)$/.exec(window.location.hash)?.[1];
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
    const target = targetId && document.getElementById(targetId);
    if (target) showLinkedProject(target);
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

window.addEventListener('hashchange', () => {
  const targetId = linkedProjectId();
  if (!targetId) return;
  const target = document.getElementById(targetId);
  if (target) {
    showLinkedProject(target);
  } else {
    searchInput.value = '';
    searchProjects(0, targetId);
  }
});

searchProjects(0, linkedProjectId());
