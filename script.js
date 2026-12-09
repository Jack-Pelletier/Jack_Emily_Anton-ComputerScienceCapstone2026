const uploadForm = document.querySelector('.upload-form');

if (uploadForm) {
  const fileInput = document.querySelector('#projectFile');
  const fileName = document.querySelector('.file-name-display');
  const dropArea = document.querySelector('.file-drop-area');
  const status = document.querySelector('#uploadStatus');
  const submitButton = uploadForm.querySelector('button[type="submit"]');

  function showFile() {
    const file = fileInput.files[0];
    fileName.textContent = file ? file.name : 'No file selected';
    fileInput.setCustomValidity('');
    status.textContent = '';
    status.className = '';

    if (file && !file.name.toLowerCase().endsWith('.pdf')) {
      fileInput.setCustomValidity('Please choose a PDF file.');
    } else if (file && file.size > 10 * 1024 * 1024) {
      fileInput.setCustomValidity('The PDF must be 10 MB or smaller.');
    }

    if (!fileInput.validity.valid && file) {
      status.textContent = fileInput.validationMessage;
      status.className = 'status-error';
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

      // Wire up the optional-field reveal buttons
      for (const btn of block.querySelectorAll('.add-contact-btn')) {
        const fieldName = btn.dataset.reveals;
        const row = block.querySelector(`[data-field-row="${fieldName}"]`);
        btn.addEventListener('click', () => {
          row.hidden = false;
          btn.hidden = true;
          row.querySelector('input').focus();
        });

        // Remove button: clears and hides the field, and brings back its "+" button
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'remove-contact-btn';
        removeBtn.textContent = 'Remove';
        removeBtn.setAttribute('aria-label', 'Remove ' + btn.textContent.replace('+', '').trim());
        removeBtn.addEventListener('click', () => {
          const input = row.querySelector('input');
          input.value = '';
          input.setCustomValidity('');
          row.hidden = true;
          btn.hidden = false;
          updateTeamNameValidity();
          btn.focus();
        });
        row.append(removeBtn);
      }

      teamMembers.append(block);
    }
    updateTeamNameValidity();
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

  function updateTeamNameValidity() {
    const filledNames = Array.from(teamMembers.querySelectorAll('[data-required-name]'))
      .filter(input => input.value.trim());
    let missingContactName = false;

    for (const block of teamMembers.children) {
      const nameInput = block.querySelector('[data-required-name]');
      const contactFields = block.querySelectorAll('.optional-contact-fields input');
      const hasContactDetails = Array.from(contactFields).some(input => input.value.trim());
      const isOnlyName = filledNames.length === 1 && filledNames[0] === nameInput;
      block.querySelector('[data-name-marker]').hidden = !hasContactDetails && !isOnlyName;
      nameInput.setCustomValidity('');
      if (hasContactDetails && !nameInput.value.trim()) {
        missingContactName = true;
        nameInput.setCustomValidity('Please enter a name for this team member.');
      }
    }

    // A name in any row satisfies the team requirement, including a private name.
    if (!filledNames.length && !missingContactName) {
      const firstNameInput = teamMembers.querySelector('[data-required-name]');
      teamMembers.querySelector('[data-name-marker]').hidden = false;
      firstNameInput.setCustomValidity('Enter at least one team member’s name.');
    }
  }

  teamMembers.addEventListener('input', updateTeamNameValidity);
  teamSize.addEventListener('change', renderTeamMembers);
  renderTeamMembers();

  fileInput.addEventListener('change', showFile);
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
    updateTeamNameValidity();
    if (!uploadForm.reportValidity()) return;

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

  // Sample featured projects (see featured-projects.js) that match the search text.
  function featuredMatches(term) {
    const needle = term.toLowerCase();
    return (window.featuredProjects || []).filter(project =>
      [project.ProjectName, project.ProjectDescription, project.Industry, project.Keywords]
        .some(text => (text || '').toLowerCase().includes(needle)));
  }

  function buildCard(project) {
    const card = document.createElement('article');
    card.className = 'project-card';

    if (project.ImageURL) {
      const image = document.createElement('img');
      image.className = 'project-card-image';
      image.src = project.ImageURL;
      image.alt = project.ProjectName;
      card.append(image);
    }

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

    const pdfUrl = project.PDFURL ||
      (project.PDFID ? '/api/projects/' + encodeURIComponent(project.ProjectID) + '/pdf' : '');
    if (pdfUrl) {
      const pdfLink = document.createElement('a');
      pdfLink.href = pdfUrl;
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

      const shown = [...featuredMatches(searchInput.value.trim()), ...projects];
      for (const project of shown) results.append(buildCard(project));

      if (shown.length) {
        status.textContent = shown.length + (shown.length === 1 ? ' project found.' : ' projects found.');
      } else if (!searchInput.value.trim()) {
        status.textContent = 'Capstone Street currently has no projects.';
        status.className = 'status-error';
      } else {
        status.textContent = 'No projects match your search.';
      }
    } catch (error) {
      // Sample featured projects still show when the database cannot be reached.
      for (const project of featuredMatches(searchInput.value.trim())) results.append(buildCard(project));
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
}
