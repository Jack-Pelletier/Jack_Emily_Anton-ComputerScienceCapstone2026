const detailsDialog = document.createElement('dialog');
detailsDialog.id = 'projectDetails';
detailsDialog.className = 'project-dialog';
detailsDialog.setAttribute('aria-labelledby', 'projectDetailsTitle');
detailsDialog.innerHTML = `
  <div class="project-dialog-heading">
    <h2 id="projectDetailsTitle"></h2>
    <form method="dialog">
      <button class="project-dialog-close" type="submit" aria-label="Close project details" autofocus>&times;</button>
    </form>
  </div>
  <div id="projectDetailsContent" class="project-dialog-content"></div>
`;
document.querySelector('main').append(detailsDialog);
const detailsTitle = detailsDialog.querySelector('h2');
const detailsContent = detailsDialog.querySelector('.project-dialog-content');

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

export function projectPdfLink(project) {
  const link = document.createElement('a');
  link.className = 'project-pdf';
  link.href = '/api/projects/' + encodeURIComponent(project.ProjectID) + '/pdf';
  link.textContent = 'View PDF';
  link.setAttribute('aria-label', 'View PDF for ' + (project.ProjectName || 'Untitled project') + ' (opens in a new tab)');
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

export function openProjectDetails(project) {
  detailsTitle.textContent = project.ProjectName || 'Untitled project';
  detailsContent.replaceChildren();
  for (const [label, value] of [
    ['Industry', project.Industry],
    ['Abstract', project.ProjectDescription],
    ['Keywords', project.Keywords]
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
    heading.textContent = 'Project team';
    detailsContent.append(heading, projectTeam(project.Team));
  }
  if (project.PDFID) detailsContent.append(projectPdfLink(project));
  if (!detailsDialog.open) detailsDialog.showModal();
  detailsContent.scrollTop = 0;
}
