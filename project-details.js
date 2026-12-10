const detailsDialog = document.createElement('dialog');
detailsDialog.id = 'projectDetails';
detailsDialog.className = 'project-dialog project-detail-card';
detailsDialog.setAttribute('aria-labelledby', 'projectDetailsTitle');
detailsDialog.innerHTML = `
  <form class="project-detail-close" method="dialog">
    <button class="project-dialog-close" type="submit" aria-label="Close project details" autofocus>&times;</button>
  </form>
  <div class="project-dialog-media"></div>
  <section class="project-dialog-reading" aria-labelledby="projectDetailsTitle" tabindex="0">
    <h2 id="projectDetailsTitle"></h2>
    <div class="project-dialog-content"></div>
  </section>
`;
document.querySelector('main').append(detailsDialog);
const detailsTitle = detailsDialog.querySelector('h2');
const detailsContent = detailsDialog.querySelector('.project-dialog-content');
const detailsMedia = detailsDialog.querySelector('.project-dialog-media');
const detailsReading = detailsDialog.querySelector('.project-dialog-reading');

function projectTeam(people) {
  const list = document.createElement('ul');
  list.className = 'project-team';
  for (const person of people) {
    const line = document.createElement('li');
    if (person.name) {
      const name = document.createElement('strong');
      name.textContent = person.name;
      line.append(name);
    }
    for (const value of [person.email, person.phone].filter(Boolean)) {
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

export function projectPdfLink(project) {
  const link = document.createElement('a');
  link.className = 'project-pdf';
  link.href = '/api/projects/' + encodeURIComponent(project.ProjectID) + '/pdf';
  link.setAttribute('aria-label', 'View PDF for ' + (project.ProjectName || 'Untitled project') + ' (opens in a new tab)');
  link.target = '_blank';
  link.rel = 'noopener';

  const label = document.createElement('span');
  label.textContent = 'View PDF';
  const thumbnail = document.createElement('img');
  thumbnail.alt = '';
  thumbnail.loading = 'lazy';
  thumbnail.decoding = 'async';
  thumbnail.addEventListener('error', () => thumbnail.remove(), { once: true });
  thumbnail.src = link.getAttribute('href') + '/preview';
  link.append(thumbnail, label);
  return link;
}

export function openProjectDetails(project) {
  detailsTitle.textContent = project.ProjectName || 'Untitled project';
  detailsMedia.replaceChildren(project.PDFID ? projectPdfLink(project) : 'No PDF available.');
  detailsContent.replaceChildren();
  for (const [label, value] of [
    ['Industry', project.Industry],
    ['Keywords', project.Keywords],
    ['Abstract', project.ProjectDescription]
  ]) {
    if (!value) continue;
    const heading = document.createElement('h3');
    heading.textContent = label;
    const paragraph = document.createElement('p');
    paragraph.textContent = value;
    detailsContent.append(heading, paragraph);
  }
  if (project.Team?.length) {
    const heading = document.createElement('h3');
    heading.textContent = 'Student information';
    detailsContent.append(heading, projectTeam(project.Team));
  }
  if (!detailsDialog.open) detailsDialog.showModal();
  detailsReading.scrollTop = 0;
}
