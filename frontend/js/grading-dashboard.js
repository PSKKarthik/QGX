
let allTests = [];
let allSubmissions = [];
let currentFilter = 'all';
let selectedTestId = '';


    const options = { method, headers };
    if (body) options.body = JSON.stringify(body);

    try {
        const response = await fetch(`${API_URL}${endpoint}`, options);
        const data = await response.json();
        
        if (!response.ok) throw new Error(data.message || 'API request failed');
        return data;
    } catch (error) {
        console.error('API Error:', error);
        showToast(error.message, 'error');
        throw error;
    }
};


// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    if (!getAuthToken()) {
        window.location.href = '../login/role-select.html';
        return;
    }

    await loadTests();
});

// Load Tests
const loadTests = async () => {
    try {
        const response = await apiCall('/tests/teacher/my-tests');
        allTests = response.tests || [];
        
        const selector = document.getElementById('testSelector');
        selector.innerHTML = '<option value="">-- Choose a test --</option>' + 
            allTests.map(test => `<option value="${test._id}">${test.testName} (${test.testId})</option>`).join('');
    } catch (error) {
        console.error('Failed to load tests:', error);
    }
};

// Load Submissions
const loadSubmissions = async () => {
    const testId = document.getElementById('testSelector').value;
    if (!testId) {
        allSubmissions = [];
        displaySubmissions();
        return;
    }

    selectedTestId = testId;
    const selectedTest = allTests.find(t => t._id === testId);
    document.getElementById('testTitle').textContent = selectedTest ? selectedTest.testName : 'Loading...';

    try {
        const response = await apiCall(`/grading/tests/${testId}/attempts`);
        allSubmissions = response.attempts || [];
        updateStats();
        displaySubmissions();
    } catch (error) {
        console.error('Failed to load submissions:', error);
    }
};

// Update Stats
const updateStats = () => {
    const pending = allSubmissions.filter(s => s.gradingStatus === 'pending' || s.gradingStatus === 'in-progress').length;
    const graded = allSubmissions.filter(s => s.gradingStatus === 'graded').length;
    const avgScore = allSubmissions.length > 0
        ? Math.round(allSubmissions.reduce((sum, s) => sum + (s.scorePercent || 0), 0) / allSubmissions.length)
        : 0;
    const cheatFlags = allSubmissions.filter(s => s.antiCheatScore < 50).length;

    document.getElementById('pendingCount').textContent = pending;
    document.getElementById('gradedCount').textContent = graded;
    document.getElementById('averageScore').textContent = avgScore;
    document.getElementById('cheatFlags').textContent = cheatFlags;

    animateValue('pendingCount', 0, pending, 1000);
    animateValue('gradedCount', 0, graded, 1000);
    animateValue('averageScore', 0, avgScore, 1000);
    animateValue('cheatFlags', 0, cheatFlags, 1000);
};

// Animate Value
const animateValue = (id, start, end, duration) => {
    const element = document.getElementById(id);
    const range = end - start;
    const increment = range / (duration / 16);
    let current = start;

    const timer = setInterval(() => {
        current += increment;
        if ((increment > 0 && current >= end) || (increment < 0 && current <= end)) {
            current = end;
            clearInterval(timer);
        }
        element.textContent = Math.floor(current);
    }, 16);
};

// Display Submissions
const displaySubmissions = () => {
    const container = document.getElementById('submissionsContainer');
    const emptyState = document.getElementById('emptyState');

    let filteredSubmissions = allSubmissions;

    if (currentFilter === 'pending') {
        filteredSubmissions = allSubmissions.filter(s => s.gradingStatus === 'pending' || s.gradingStatus === 'in-progress');
    } else if (currentFilter === 'graded') {
        filteredSubmissions = allSubmissions.filter(s => s.gradingStatus === 'graded');
    } else if (currentFilter === 'cheating') {
        filteredSubmissions = allSubmissions.filter(s => s.antiCheatScore < 50);
    }

    if (filteredSubmissions.length === 0) {
        container.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');
    container.innerHTML = filteredSubmissions.map(submission => createSubmissionCard(submission)).join('');
};

// Create Submission Card
const createSubmissionCard = (submission) => {
    const student = submission.studentId;
    const submittedAt = new Date(submission.submittedAt || submission.startedAt);
    
    let statusBadge = '';
    let statusColor = '';
    
    if (submission.gradingStatus === 'graded') {
        statusBadge = '<span class="bg-green-100 text-green-800 px-3 py-1 rounded-full text-xs font-semibold">Graded</span>';
        statusColor = 'border-green-200';
    } else if (submission.gradingStatus === 'in-progress') {
        statusBadge = '<span class="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-xs font-semibold">In Progress</span>';
        statusColor = 'border-blue-200';
    } else {
        statusBadge = '<span class="bg-yellow-100 text-yellow-800 px-3 py-1 rounded-full text-xs font-semibold badge-pulse">Pending</span>';
        statusColor = 'border-yellow-200';
    }

    const cheatWarning = submission.antiCheatScore < 50 ? `
        <div class="flex items-center space-x-2 text-red-600 text-sm font-semibold">
            <i class="fas fa-exclamation-triangle"></i>
            <span>Cheat Score: ${submission.antiCheatScore}%</span>
        </div>
    ` : '';

    return `
        <div class="submission-card glass-white rounded-xl overflow-hidden shadow-lg border-2 ${statusColor}">
            <div class="p-6">
                <!-- Header -->
                <div class="flex justify-between items-start mb-4">
                    <div class="flex items-center space-x-3">
                        <div class="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center">
                            <i class="fas fa-user text-purple-600 text-xl"></i>
                        </div>
                        <div>
                            <h3 class="text-lg font-bold text-gray-800">${student?.name || 'Unknown Student'}</h3>
                            <p class="text-sm text-gray-600">${student?.email || 'N/A'}</p>
                        </div>
                    </div>
                    ${statusBadge}
                </div>

                <!-- Stats Grid -->
                <div class="grid grid-cols-2 gap-3 mb-4">
                    <div class="text-center p-3 bg-purple-50 rounded-lg">
                        <div class="text-2xl font-bold text-purple-600">${Math.round(submission.scorePercent || 0)}%</div>
                        <div class="text-xs text-gray-600 mt-1">Score</div>
                    </div>
                    <div class="text-center p-3 bg-blue-50 rounded-lg">
                        <div class="text-2xl font-bold text-blue-600">${submission.totalScore || 0}/${submission.testId.totalMarks}</div>
                        <div class="text-xs text-gray-600 mt-1">Marks</div>
                    </div>
                </div>

                <!-- Additional Info -->
                <div class="space-y-2 mb-4 text-sm">
                    <div class="flex items-center justify-between">
                        <span class="text-gray-600">Submitted:</span>
                        <span class="font-semibold text-gray-800">${formatDate(submittedAt)}</span>
                    </div>
                    <div class="flex items-center justify-between">
                        <span class="text-gray-600">Time Taken:</span>
                        <span class="font-semibold text-gray-800">${calculateTimeTaken(submission)}</span>
                    </div>
                    <div class="flex items-center justify-between">
                        <span class="text-gray-600">Answered:</span>
                        <span class="font-semibold text-gray-800">${submission.correctAnswers + submission.incorrectAnswers} / ${submission.totalQuestions}</span>
                    </div>
                </div>

                ${cheatWarning}

                <!-- Action Buttons -->
                <div class="flex space-x-3 mt-4">
                    <button onclick="gradeSubmission('${submission._id}')" 
                        class="flex-1 btn-primary text-white font-semibold py-3 rounded-lg flex items-center justify-center space-x-2">
                        <i class="fas fa-pen"></i>
                        <span>${submission.gradingStatus === 'graded' ? 'Review' : 'Grade'}</span>
                    </button>
                    ${submission.antiCheatScore < 50 ? `
                        <button onclick="viewCheatReport('${submission._id}')" 
                            class="px-4 py-3 bg-red-600 text-white font-semibold rounded-lg hover:bg-red-700 transition-all">
                            <i class="fas fa-shield-alt"></i>
                        </button>
                    ` : ''}
                </div>
            </div>
        </div>
    `;
};

// Format Date
const formatDate = (date) => {
    const options = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' };
    return new Date(date).toLocaleDateString('en-US', options);
};

// Calculate Time Taken
const calculateTimeTaken = (submission) => {
    if (submission.timeSpentSeconds) {
        const minutes = Math.floor(submission.timeSpentSeconds / 60);
        const seconds = submission.timeSpentSeconds % 60;
        return `${minutes}m ${seconds}s`;
    }
    if (!submission.startedAt || !submission.submittedAt) return 'N/A';
    
    const start = new Date(submission.startedAt);
    const end = new Date(submission.submittedAt);
    const diff = Math.floor((end - start) / 1000); // in seconds
    
    const minutes = Math.floor(diff / 60);
    const seconds = diff % 60;
    
    return `${minutes}m ${seconds}s`;
};

// Filter Submissions
const filterSubmissions = (filter) => {
    currentFilter = filter;
    
    document.querySelectorAll('.filter-tab').forEach(tab => {
        tab.classList.remove('active');
    });
    
    event.target.classList.add('active');
    displaySubmissions();
};

// Refresh Submissions
const refreshSubmissions = async () => {
    showToast('Refreshing submissions...', 'success');
    await loadSubmissions();
};

// Grade Submission
const gradeSubmission = (attemptId) => {
    window.location.href = `grade-attempt.html?attemptId=${attemptId}`;
};

// View Cheat Report
const viewCheatReport = async (attemptId) => {
    try {
        const response = await apiCall(`/anticheat/attempts/${attemptId}/report`);
        const report = response.report;
        
        alert(`Anti-Cheat Report:
        
Cheat Score: ${report.cheatScore}%
Tab Switches: ${report.tabSwitches}
Fullscreen Exits: ${report.fullscreenExits}
Webcam Captures: ${report.webcamCaptures?.length || 0}
Suspicious Activity: ${report.suspiciousActivity ? 'Yes' : 'No'}

${report.suspiciousActivity ? 'This submission has been flagged for review.' : 'No major violations detected.'}`);
    } catch (error) {
        console.error('Failed to load cheat report:', error);
    }
};
