import { openProjectDetails, projectPdfLink } from './project-details.js';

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

  const summary = document.createElement('div');
  summary.className = 'project-summary';
  if (project.Industry) {
    const industry = document.createElement('p');
    industry.className = 'project-industry';
    industry.textContent = project.Industry;
    summary.append(industry);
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
  summary.append(title);
  if (project.Keywords) {
    const keywords = document.createElement('p');
    keywords.className = 'project-keywords';
    const label = document.createElement('strong');
    label.textContent = 'Keywords: ';
    keywords.append(label, project.Keywords);
    summary.append(keywords);
  }
  if (excerpt) summary.append(preview);

  const details = document.createElement('button');
  details.type = 'button';
  details.className = 'project-details-button';
  details.textContent = 'View project';
  details.setAttribute('aria-label', 'View project: ' + title.textContent);
  details.setAttribute('aria-haspopup', 'dialog');
  details.setAttribute('aria-controls', 'projectDetails');
  details.addEventListener('click', () => openProjectDetails(project));
  summary.append(details);
  card.append(summary);

  if (project.PDFID) card.append(projectPdfLink(project));
  return card;
}

function showLinkedProject(target) {
  const button = target.querySelector('.project-details-button');
  button.focus();
  button.click();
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
