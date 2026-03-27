// Load Tests
let allTests = [];
let currentFilter = 'all';

const loadTests = async () => {
    try {
        const response = await apiCall('/tests/teacher/my-tests');
        allTests = response.tests || [];
        
        updateStats();
        displayTests(allTests);
    } catch (error) {
        console.error('Failed to load tests:', error);
        document.getElementById('testsContainer').innerHTML = `
            <div class="col-span-full text-center glass-white rounded-xl p-12">
                <i class="fas fa-exclamation-triangle text-6xl text-red-500 mb-4"></i>
                <h3 class="text-xl font-bold text-gray-800 mb-2">Failed to load tests</h3>
                <p class="text-gray-600 mb-4">${error.message}</p>
                <button onclick="loadTests()" class="btn-primary text-white px-6 py-2 rounded-lg">
                    <i class="fas fa-redo mr-2"></i>Retry
                </button>
            </div>
        `;
    }
};

// Update Statistics
const updateStats = () => {
    const activeTests = allTests.filter(t => t.status === 'active').length;
    const totalAttempts = allTests.reduce((sum, t) => sum + (t.totalAttempts || 0), 0);
    const aiGenerated = allTests.filter(t => t.aiGenerated).length;

    document.getElementById('totalTests').textContent = allTests.length;
    document.getElementById('activeTests').textContent = activeTests;
    document.getElementById('totalAttempts').textContent = totalAttempts;
    document.getElementById('aiGenerated').textContent = aiGenerated;

    // Animate numbers
    animateValue('totalTests', 0, allTests.length, 1000);
    animateValue('activeTests', 0, activeTests, 1000);
    animateValue('totalAttempts', 0, totalAttempts, 1000);
    animateValue('aiGenerated', 0, aiGenerated, 1000);
};

// Animate number counting
const animateValue = (id, start, end, duration) => {
    const element = document.getElementById(id);
    const range = end - start;
    const increment = range / (duration / 16);
    let current = start;

    const timer = setInterval(() => {
        current += increment;
        if (current >= end) {
            element.textContent = end;
            clearInterval(timer);
        } else {
            element.textContent = Math.floor(current);
        }
    }, 16);
};

// Display Tests
const displayTests = (tests) => {
    const container = document.getElementById('testsContainer');
    const emptyState = document.getElementById('emptyState');
    
    // Remove skeleton loaders
    const skeletons = document.querySelectorAll('.test-skeleton');
    skeletons.forEach(s => s.remove());

    if (tests.length === 0) {
        container.classList.add('hidden');
        emptyState.classList.remove('hidden');
        return;
    }

    container.classList.remove('hidden');
    emptyState.classList.add('hidden');

    container.innerHTML = tests.map(test => createTestCard(test)).join('');
};

// Create Test Card
const createTestCard = (test) => {
    const statusColors = {
        active: 'bg-green-100 text-green-800',
        inactive: 'bg-gray-100 text-gray-800',
        draft: 'bg-yellow-100 text-yellow-800',
        scheduled: 'bg-blue-100 text-blue-800'
    };

    const status = test.status || 'draft';
    const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);

    return `
        <div class="test-card glass-white rounded-xl p-6 cursor-pointer" onclick="viewTest('${test.testId}')">
            <!-- Header -->
            <div class="flex items-start justify-between mb-4">
                <div class="flex-1">
                    <h3 class="text-xl font-bold text-gray-800 mb-1">${test.testName}</h3>
                    <p class="text-sm text-gray-600">${test.testId}</p>
                </div>
                <span class="px-3 py-1 rounded-full text-xs font-semibold ${statusColors[status] || statusColors['draft']}">
                    ${statusLabel}
                </span>
            </div>

            <!-- Description -->
            <p class="text-gray-700 mb-4 line-clamp-2">
                ${test.description || 'No description provided'}
            </p>

            <!-- Stats -->
            <div class="grid grid-cols-3 gap-4 mb-4 pb-4 border-b border-gray-200">
                <div class="text-center">
                    <i class="fas fa-question-circle text-purple-600 mb-1"></i>
                    <p class="text-sm font-semibold text-gray-800">${test.questionCount || 0}</p>
                    <p class="text-xs text-gray-600">Questions</p>
                </div>
                <div class="text-center">
                    <i class="fas fa-clock text-blue-600 mb-1"></i>
                    <p class="text-sm font-semibold text-gray-800">${test.duration}</p>
                    <p class="text-xs text-gray-600">Minutes</p>
                </div>
                <div class="text-center">
                    <i class="fas fa-users text-green-600 mb-1"></i>
                    <p class="text-sm font-semibold text-gray-800">${test.totalAttempts || 0}</p>
                    <p class="text-xs text-gray-600">Attempts</p>
                </div>
            </div>

            <!-- Footer Actions -->
            <div class="flex items-center justify-between">
                <div class="flex items-center space-x-2">
                    ${test.aiGenerated ? '<span class="inline-flex items-center px-2 py-1 rounded bg-purple-100 text-purple-800 text-xs font-semibold"><i class="fas fa-robot mr-1"></i>AI</span>' : ''}
                    ${(test.antiCheat?.tabSwitch || test.antiCheat?.fullscreenLock || test.antiCheat?.webcamProctoring?.enabled) ? '<span class="inline-flex items-center px-2 py-1 rounded bg-red-100 text-red-800 text-xs font-semibold"><i class="fas fa-shield-alt mr-1"></i>Secure</span>' : ''}
                </div>
                <div class="flex items-center space-x-2">
                    <button onclick="toggleTestStatus(event, '${test.testId}', '${test.status}')" 
                            class="p-2 rounded-lg hover:bg-gray-100 transition-all"
                            title="${test.status === 'active' ? 'Deactivate' : 'Activate'}">
                        <i class="fas fa-${test.status === 'active' ? 'pause' : 'play'} text-gray-600"></i>
                    </button>
                    <button onclick="editTest(event, '${test.testId}')" 
                            class="p-2 rounded-lg hover:bg-gray-100 transition-all"
                            title="Edit">
                        <i class="fas fa-edit text-gray-600"></i>
                    </button>
                    <button onclick="deleteTest(event, '${test.testId}')" 
                            class="p-2 rounded-lg hover:bg-gray-100 transition-all"
                            title="Delete">
                        <i class="fas fa-trash text-red-600"></i>
                    </button>
                </div>
            </div>
        </div>
    `;
};

// Filter Tests
const filterTests = (filter) => {
    currentFilter = filter;
    
    // Update active tab
    document.querySelectorAll('.filter-tab').forEach(tab => {
        tab.classList.remove('active', 'bg-purple-600', 'text-white');
        if (tab.dataset.filter === filter) {
            tab.classList.add('active', 'bg-purple-600', 'text-white');
        } else {
            tab.classList.add('text-gray-700');
        }
    });

    // Filter tests
    let filtered = allTests;
    if (filter === 'active') {
        filtered = allTests.filter(t => t.status === 'active');
    } else if (filter === 'inactive') {
        filtered = allTests.filter(t => t.status === 'inactive' || t.status === 'draft');
    } else if (filter === 'scheduled') {
        filtered = allTests.filter(t => t.availableFrom && new Date(t.availableFrom) > new Date());
    }

    displayTests(filtered);
};

// Search Tests
document.getElementById('searchInput')?.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase();
    const filtered = allTests.filter(test => 
        (test.testName || '').toLowerCase().includes(query) ||
        (test.testId || '').toLowerCase().includes(query) ||
        (test.description || '').toLowerCase().includes(query)
    );
    displayTests(filtered);
});

// Show/Hide Create Test Modal
const showCreateTestModal = () => {
    document.getElementById('createTestModal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
};

const hideCreateTestModal = () => {
    document.getElementById('createTestModal').classList.add('hidden');
    document.body.style.overflow = 'auto';
    document.getElementById('createTestForm').reset();
    document.getElementById('batchInputContainer')?.style.setProperty('display', 'none');
};

// Toggle Batch Input Field
const toggleBatchInput = () => {
    const visibility = document.getElementById('testVisibility').value;
    const batchContainer = document.getElementById('batchInputContainer');
    const batchInput = document.getElementById('testBatch');
    
    if (visibility === 'batch-specific') {
        batchContainer.style.display = 'block';
        batchInput.required = true;
    } else {
        batchContainer.style.display = 'none';
        batchInput.required = false;
        batchInput.value = '';
    }
};

// Handle Create Test Form Submission
document.getElementById('createTestForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    // Get visibility settings
    const visibilityValue = document.getElementById('testVisibility').value;
    const batchValue = document.getElementById('testBatch')?.value || '';
    
    // Build visibility object based on selection
    let visibility = {
        scope: 'batch',
        batch: '',
        taggedIds: [],
        courseStudents: false
    };

    if (visibilityValue === 'batch-specific') {
        if (!batchValue.trim()) {
            showToast('Please enter a batch name', 'error');
            return;
        }
        visibility.scope = 'batch';
        visibility.batch = batchValue.trim().toUpperCase();
    } else if (visibilityValue === 'individual') {
        visibility.scope = 'individual';
    } else if (visibilityValue === 'course') {
        visibility.scope = 'course';
        visibility.courseStudents = true;
    } else {
        visibility.scope = 'batch';
        visibility.batch = ''; // Empty means all batches
    }

    const formData = {
        testName: document.getElementById('testTitle').value.trim(),
        description: document.getElementById('testDescription').value.trim(),
        duration: parseInt(document.getElementById('testDuration').value),
        totalMarks: parseInt(document.getElementById('testMarks').value),
        difficulty: document.getElementById('testDifficulty')?.value || 'medium',
        visibility: visibility,
        availableFrom: document.getElementById('testStartTime').value || null,
        availableTill: document.getElementById('testEndTime').value || null,
        antiCheat: {
            questionShuffle: document.getElementById('shuffleQuestions')?.checked || false,
            optionShuffle: document.getElementById('shuffleQuestions')?.checked || false,
            tabSwitch: document.getElementById('antiCheat')?.checked || false,
            fullscreenLock: document.getElementById('antiCheat')?.checked || false,
            webcamProctoring: {
                enabled: document.getElementById('antiCheat')?.checked || false,
                intervalMinutes: 5
            }
        },
        revealAnswers: document.getElementById('showResults')?.checked ? 'immediate' : 'after_close'
    };

    // Validate required fields
    if (!formData.testName) {
        showToast('Test title is required', 'error');
        return;
    }
    if (!formData.duration || formData.duration < 5) {
        showToast('Duration must be at least 5 minutes', 'error');
        return;
    }
    if (!formData.totalMarks || formData.totalMarks < 1) {
        showToast('Total marks must be at least 1', 'error');
        return;
    }

    try {
        const response = await apiCall('/tests/create', 'POST', formData);
        showToast('Test created successfully!');
        hideCreateTestModal();
        
        // Redirect to add questions
        setTimeout(() => {
            window.location.href = `add-questions.html?testId=${response.test.testId}`;
        }, 500);
    } catch (error) {
        console.error('Failed to create test:', error);
        showToast(error.message || 'Failed to create test', 'error');
    }
});

// View Test Details
const viewTest = (testId) => {
    window.location.href = `test-details.html?testId=${testId}`;
};

// Edit Test
const editTest = (event, testId) => {
    event.stopPropagation();
    window.location.href = `edit-test.html?testId=${testId}`;
};

// Toggle Test Status
const toggleTestStatus = async (event, testId, currentStatus) => {
    event.stopPropagation();
    
    const action = currentStatus === 'active' ? 'deactivate' : 'activate';
    
    if (!confirm(`Are you sure you want to ${action} this test?`)) {
        return;
    }

    try {
        // For activation, send availability window
        const requestBody = action === 'activate' ? {
            availableFrom: new Date().toISOString(),
            availableTill: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
        } : null;

        const response = await apiCall(`/tests/${testId}/${action}`, 'PATCH', requestBody);
        showToast(`Test ${action}d successfully!`);
        loadTests();
    } catch (error) {
        console.error(`Failed to ${action} test:`, error);
        showToast(error.message || `Failed to ${action} test`, 'error');
    }
};

// Delete Test
const deleteTest = async (event, testId) => {
    event.stopPropagation();
    
    if (!confirm('Are you sure you want to delete this test? This action cannot be undone.')) {
        return;
    }

    try {
        await apiCall(`/tests/${testId}`, 'DELETE');
        showToast('Test deleted successfully!');
        loadTests();
    } catch (error) {
        console.error('Failed to delete test:', error);
    }
};

// Close modal on outside click
document.getElementById('createTestModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'createTestModal') {
        hideCreateTestModal();
    }
});

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    // Check authentication
    if (!getAuthToken()) {
        window.location.href = '../login/role-select.html';
        return;
    }

    loadTests();
});
