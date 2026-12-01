const uploadForm = document.querySelector('.upload-form');

if (uploadForm) {
  const fileInput = document.querySelector('#projectFile');
  const fileName = document.querySelector('.file-name-display');
  const dropArea = document.querySelector('.file-drop-area');
  const filePrompt = dropArea.querySelector('.file-drop-text');
  const browseLabel = dropArea.querySelector('.file-browse-btn');
  const status = document.querySelector('#uploadStatus');
  const submitButton = uploadForm.querySelector('button[type="submit"]');

  function showFile() {
    const file = fileInput.files[0];
    fileInput.setCustomValidity('');
    status.textContent = '';
    status.className = '';

    if (file && !file.name.toLowerCase().endsWith('.pdf')) {
      fileInput.setCustomValidity('Please choose a PDF file.');
    } else if (file && file.size > 10 * 1024 * 1024) {
      fileInput.setCustomValidity('The PDF must be 10 MB or smaller.');
    }

    fileName.textContent = file ? file.name : '';
    browseLabel.textContent = file ? 'Change PDF' : 'Browse File';
    if (!file) {
      delete dropArea.dataset.state;
      filePrompt.textContent = 'Drag & drop your PDF here';
    } else if (fileInput.validity.valid) {
      dropArea.dataset.state = 'selected';
      filePrompt.textContent = 'PDF selected';
    } else {
      dropArea.dataset.state = 'invalid';
      filePrompt.textContent = fileInput.validationMessage;
    }
  }

  // One block of contact fields per team member, driven by the team size dropdown.
  const teamSize = document.querySelector('#teamSize');
  const teamMembers = document.querySelector('#teamMembers');
  const memberTemplate = document.querySelector('#teamMemberTemplate');
  const maxTeamMembers = 3;

  for (let count = 1; count <= maxTeamMembers; count++) {
    teamSize.append(new Option(count === 1 ? '1 person' : count + ' people', String(count)));
  }

  function renderTeamMembers() {
    const count = Number(teamSize.value) || 1;
    while (teamMembers.children.length > count) teamMembers.lastElementChild.remove();
    while (teamMembers.children.length < count) {
      const number = teamMembers.children.length + 1;
      const block = memberTemplate.content.firstElementChild.cloneNode(true);
      block.querySelector('.team-member-title').textContent = 'Team Member ' + number;
      for (const input of block.querySelectorAll('[data-field]')) {
        input.id = input.dataset.field + '_' + number;
      }
      for (const label of block.querySelectorAll('[data-for]')) {
        label.htmlFor = label.dataset.for + '_' + number;
      }
      teamMembers.append(block);
    }
  }

  function readTeamMembers() {
    return Array.from(teamMembers.children).map((block) => {
      const member = {};
      for (const input of block.querySelectorAll('[data-field]')) {
        member[input.dataset.field] = input.value.trim();
      }
      const hasInfo = Object.values(member).some(Boolean);
      member.anonymous = block.querySelector('[data-anonymous]').checked;
      return hasInfo ? member : null;
    }).filter(Boolean);
  }

  teamSize.addEventListener('change', renderTeamMembers);
  renderTeamMembers();

  fileInput.addEventListener('change', showFile);
  showFile();
  fileInput.addEventListener('invalid', () => {
    status.textContent = fileInput.validationMessage;
    status.className = 'status-error';
  });

  dropArea.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropArea.classList.add('drag-over');
  });

  dropArea.addEventListener('dragleave', () => {
    dropArea.classList.remove('drag-over');
  });

  dropArea.addEventListener('drop', (event) => {
    event.preventDefault();
    dropArea.classList.remove('drag-over');
    if (submitButton.disabled) return;

    if (event.dataTransfer.files.length !== 1) {
      status.textContent = 'Please drop one PDF file.';
      status.className = 'status-error';
      return;
    }

    fileInput.files = event.dataTransfer.files;
    showFile();
  });

  uploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitButton.disabled) return;

    const formData = new FormData(uploadForm);
    formData.append('contacts', JSON.stringify(readTeamMembers()));
    submitButton.disabled = true;
    submitButton.textContent = 'Submitting…';
    status.textContent = 'Uploading your project…';
    status.className = '';

    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        body: formData
      });
      const result = await response.json().catch(() => {
        throw new Error('The server returned an unexpected response. Please try again.');
      });
      if (!response.ok) throw new Error(result.error || 'The project could not be submitted.');

      uploadForm.reset();
      teamMembers.replaceChildren();
      renderTeamMembers();
      showFile();
      status.textContent = result.message || 'Your project was submitted for faculty review.';
      status.className = 'status-success';
    } catch (error) {
      status.textContent = error instanceof TypeError
        ? 'Could not reach the server. Check your connection and try again.'
        : error.message;
      status.className = 'status-error';
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = 'Submit Project';
    }
  });
}

const searchForm = document.querySelector('#projectSearchForm');

if (searchForm) {
  const searchInput = document.querySelector('#projectSearch');
  const searchButton = searchForm.querySelector('button');
  const results = document.querySelector('#projectResults');
  const status = document.querySelector('#projectsStatus');

  async function loadProjects() {
    if (searchButton.disabled) return;
    searchButton.disabled = true;
    status.textContent = 'Loading projects…';
    status.className = '';
    results.replaceChildren();

    try {
      const response = await fetch('/api/projects?search=' + encodeURIComponent(searchInput.value.trim()));
      const projects = await response.json().catch(() => {
        throw new Error('The server returned an unexpected response. Please try again.');
      });
      if (!response.ok) throw new Error(projects.error || 'Projects could not be loaded.');

      for (const project of projects) {
        const card = document.createElement('article');
        card.className = 'project-card';

        const title = document.createElement('h3');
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

        results.append(card);
      }

      if (projects.length) {
        status.textContent = projects.length + (projects.length === 1 ? ' project found.' : ' projects found.');
      } else if (!searchInput.value.trim()) {
        status.textContent = 'Capstone Street currently has no projects.';
        status.className = 'status-error';
      } else {
        status.textContent = 'No projects match your search.';
      }
    } catch (error) {
      status.textContent = error instanceof TypeError
        ? 'Could not reach the server. Please try searching again.'
        : error.message;
      status.className = 'status-error';
    } finally {
      searchButton.disabled = false;
    }
  }

  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    loadProjects();
  });

  loadProjects();

  // Display featured projects on the homepage
const featuredProjectCards = document.querySelectorAll('.featured-project');

if (featuredProjectCards.length > 0) {

  async function loadFeaturedProjects() {

    try {

      const response = await fetch('/api/projects?search=');

      if (!response.ok) {
        throw new Error('Failed to retrieve featured projects');
      }

      const projects = await response.json();

      // Display up to three projects
      const featuredProjects = projects.slice(0, 3);

      featuredProjectCards.forEach((card, index) => {

        const project = featuredProjects[index];

        const title = card.querySelector('h2');
        const description = card.querySelector('p');

        if (!project) {
          title.textContent = '';
          description.textContent = '';
          return;
        }

        // Project title
        title.textContent = project.ProjectName || '';

        // Project description
        const fullDescription = project.ProjectDescription || '';

        // Shorten long descriptions
        description.textContent = fullDescription.length > 120
          ? fullDescription.substring(0, 120).trimEnd() + '...'
          : fullDescription;

      });

    } catch (error) {

      console.error('Error loading featured projects:', error);

    }

  }

  loadFeaturedProjects();

  console.log("Script.js is running");

const featuredCardsTest = document.querySelectorAll('.featured-project');

console.log("Featured project cards found:", featuredCardsTest.length);

}
}
