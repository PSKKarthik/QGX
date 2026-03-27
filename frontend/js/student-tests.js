
let allTests = [];
let currentFilter = 'available';
let selectedTestForStart = null;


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
    await loadStats();
});

// Load Available Tests
const loadTests = async () => {
    try {
        const response = await apiCall('/tests/student/available');
        allTests = response.tests || [];
        displayTests();
    } catch (error) {
        console.error('Failed to load tests:', error);
    }
};

// Load Student Stats
const loadStats = async () => {
    try {
        const response = await apiCall('/attempts/my-attempts');
        const attempts = response.attempts || [];
        
        const completed = attempts.filter(a => a.status === 'completed').length;
        const totalXP = attempts.reduce((sum, a) => sum + (a.xpEarned || 0), 0);
        const avgScore = attempts.length > 0 
            ? Math.round(attempts.reduce((sum, a) => sum + (a.scorePercentage || 0), 0) / attempts.length)
            : 0;

        document.getElementById('completedCount').textContent = completed;
        document.getElementById('totalXP').textContent = totalXP;
        document.getElementById('averageScore').textContent = avgScore;

        animateValue('completedCount', 0, completed, 1000);
        animateValue('totalXP', 0, totalXP, 1000);
        animateValue('averageScore', 0, avgScore, 1000);
    } catch (error) {
        console.error('Failed to load stats:', error);
    }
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

// Display Tests
const displayTests = () => {
    const container = document.getElementById('testsContainer');
    const emptyState = document.getElementById('emptyState');
    
    let filteredTests = allTests;
    
    const now = new Date();
    
    if (currentFilter === 'available') {
        filteredTests = allTests.filter(t => {
            const startTime = t.availableFrom ? new Date(t.availableFrom) : null;
            const endTime = t.availableTill ? new Date(t.availableTill) : null;
            const isActive = t.status === 'active';
            const isStarted = !startTime || startTime <= now;
            const isNotEnded = !endTime || endTime > now;
            return isActive && isStarted && isNotEnded && !(t.attemptsTaken > 0);
        });
    } else if (currentFilter === 'upcoming') {
        filteredTests = allTests.filter(t => {
            const startTime = t.availableFrom ? new Date(t.availableFrom) : null;
            return startTime && startTime > now;
        });
    } else if (currentFilter === 'completed') {
        filteredTests = allTests.filter(t => t.attemptsTaken > 0);
    }

    document.getElementById('availableCount').textContent = filteredTests.length;

    if (filteredTests.length === 0) {
        container.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');
    container.innerHTML = filteredTests.map(test => createTestCard(test)).join('');
};

// Create Test Card
const createTestCard = (test) => {
    const now = new Date();
    const startTime = test.availableFrom ? new Date(test.availableFrom) : null;
    const endTime = test.availableTill ? new Date(test.availableTill) : null;
    
    let statusBadge = '';
    let actionButton = '';
    
    if (test.attemptsTaken > 0) {
        statusBadge = '<span class="bg-green-100 text-green-800 px-3 py-1 rounded-full text-xs font-semibold">Completed</span>';
        actionButton = `<button onclick="viewResult('${test.testId}')" class="w-full btn-primary text-white font-semibold py-3 rounded-lg">View Results</button>`;
    } else if (startTime && startTime > now) {
        statusBadge = '<span class="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-xs font-semibold badge-pulse">Upcoming</span>';
        actionButton = `<button class="w-full bg-gray-300 text-gray-600 font-semibold py-3 rounded-lg cursor-not-allowed" disabled>Starts ${formatDate(startTime)}</button>`;
    } else if (endTime && endTime < now) {
        statusBadge = '<span class="bg-red-100 text-red-800 px-3 py-1 rounded-full text-xs font-semibold">Expired</span>';
        actionButton = `<button class="w-full bg-gray-300 text-gray-600 font-semibold py-3 rounded-lg cursor-not-allowed" disabled>Expired</button>`;
    } else {
        statusBadge = '<span class="bg-green-100 text-green-800 px-3 py-1 rounded-full text-xs font-semibold badge-pulse">Available</span>';
        actionButton = `<button onclick="confirmStart('${test.testId}')" class="w-full btn-primary text-white font-semibold py-3 rounded-lg">Start Test</button>`;
    }

    return `
        <div class="test-card glass-white rounded-xl overflow-hidden shadow-lg">
            <div class="p-6">
                <!-- Header -->
                <div class="flex justify-between items-start mb-4">
                    <h3 class="text-xl font-bold text-gray-800 flex-1">${test.testName}</h3>
                    ${statusBadge}
                </div>

                <!-- Test ID -->
                <div class="flex items-center space-x-2 mb-3">
                    <i class="fas fa-hashtag text-gray-400"></i>
                    <span class="text-sm font-mono text-gray-600">${test.testId}</span>
                </div>

                <!-- Description -->
                ${test.description ? `
                    <p class="text-gray-600 text-sm mb-4 line-clamp-2">${test.description}</p>
                ` : ''}

                <!-- Stats Grid -->
                <div class="grid grid-cols-3 gap-3 mb-4">
                    <div class="text-center p-3 bg-purple-50 rounded-lg">
                        <div class="text-2xl font-bold text-purple-600">${test.questionCount || 0}</div>
                        <div class="text-xs text-gray-600 mt-1">Questions</div>
                    </div>
                    <div class="text-center p-3 bg-blue-50 rounded-lg">
                        <div class="text-2xl font-bold text-blue-600">${test.duration}</div>
                        <div class="text-xs text-gray-600 mt-1">Minutes</div>
                    </div>
                    <div class="text-center p-3 bg-green-50 rounded-lg">
                        <div class="text-2xl font-bold text-green-600">${test.totalMarks}</div>
                        <div class="text-xs text-gray-600 mt-1">Marks</div>
                    </div>
                </div>

                <!-- Badges -->
                <div class="flex flex-wrap gap-2 mb-4">
                    ${test.aiGenerated ? '<span class="bg-purple-100 text-purple-800 px-2 py-1 rounded text-xs"><i class="fas fa-robot mr-1"></i>AI</span>' : ''}
                    ${(test.antiCheat?.tabSwitch || test.antiCheat?.fullscreenLock || test.antiCheat?.webcamProctoring?.enabled) ? '<span class="bg-red-100 text-red-800 px-2 py-1 rounded text-xs"><i class="fas fa-shield-alt mr-1"></i>Secure</span>' : ''}
                    ${test.antiCheat?.questionShuffle ? '<span class="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-xs"><i class="fas fa-random mr-1"></i>Shuffled</span>' : ''}
                </div>

                <!-- Action Button -->
                ${actionButton}
            </div>
        </div>
    `;
};

// Format Date
const formatDate = (date) => {
    const options = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' };
    return new Date(date).toLocaleDateString('en-US', options);
};

// Filter Tests
const filterTests = (filter) => {
    currentFilter = filter;
    
    document.querySelectorAll('.filter-tab').forEach(tab => {
        tab.classList.remove('active');
    });
    
    event.target.classList.add('active');
    displayTests();
};

// Refresh Tests
const refreshTests = async () => {
    showToast('Refreshing tests...', 'success');
    await loadTests();
    await loadStats();
};

// Show Code Modal
const showCodeModal = () => {
    document.getElementById('codeModal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    document.getElementById('testCodeInput').focus();
};

const hideCodeModal = () => {
    document.getElementById('codeModal').classList.add('hidden');
    document.body.style.overflow = 'auto';
    document.getElementById('testCodeInput').value = '';
};

// Verify Test Code
const verifyTestCode = async (e) => {
    e.preventDefault();
    
    const code = document.getElementById('testCodeInput').value.toUpperCase();
    
    try {
        const response = await apiCall('/tests/check-code', 'POST', { testCode: code });
        showToast('Test found! Redirecting...', 'success');
        hideCodeModal();
        
        setTimeout(() => {
            confirmStart(response.test._id);
        }, 500);
    } catch (error) {
        console.error('Invalid test code:', error);
    }
};

// Confirm Start
const confirmStart = async (testId) => {
    try {
        const response = await apiCall(`/tests/${testId}`);
        const test = response.test;
        
        selectedTestForStart = test;
        
        document.getElementById('startTestTitle').textContent = test.testName;
        document.getElementById('startDuration').textContent = `${test.duration} minutes`;
        document.getElementById('startQuestions').textContent = test.questionCount || test.questions?.length || 0;
        document.getElementById('startMarks').textContent = test.totalMarks;
        
        // Update instructions
        const instructions = [
            'Test will be fullscreen - do not exit or switch tabs',
            `You have ${test.duration} minutes to complete the test`,
            'Timer will countdown automatically',
            'Submit before time runs out'
        ];
        
        if (test.antiCheat?.tabSwitch || test.antiCheat?.fullscreenLock || test.antiCheat?.webcamProctoring?.enabled) {
            instructions.push('Your webcam may be monitored during the test');
            instructions.push('Tab switches and exits will be logged');
        }
        
        document.getElementById('startInstructions').innerHTML = instructions.map(i => `<li>${i}</li>`).join('');
        
        document.getElementById('startModal').classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    } catch (error) {
        console.error('Failed to load test details:', error);
    }
};

const hideStartModal = () => {
    document.getElementById('startModal').classList.add('hidden');
    document.body.style.overflow = 'auto';
    selectedTestForStart = null;
};

// Start Test
const startTest = async () => {
    if (!selectedTestForStart) return;
    
    try {
        const response = await apiCall(`/attempts/tests/${selectedTestForStart._id}/start`, 'POST', {});
        
        // Redirect to test taking page
        window.location.href = `take-test.html?attemptId=${response.attempt._id}`;
    } catch (error) {
        console.error('Failed to start test:', error);
        hideStartModal();
    }
};

// View Result
const viewResult = (testId) => {
    window.location.href = `test-results.html?testId=${testId}`;
};

// Close modals on outside click
document.getElementById('codeModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'codeModal') hideCodeModal();
});

document.getElementById('startModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'startModal') hideStartModal();
});
