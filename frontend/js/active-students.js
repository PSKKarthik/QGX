
let testId = '';
let autoRefreshInterval = null;
let isAutoRefreshing = false;


    const options = { method, headers };
    if (body) options.body = JSON.stringify(body);

    try {
        const response = await fetch(`${API_URL}${endpoint}`, options);
        const data = await response.json();
        
        if (!response.ok) throw new Error(data.message || 'API request failed');
        return data;
    } catch (error) {
        console.error('API Error:', error);
        throw error;
    }
};

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    if (!getAuthToken()) {
        window.location.href = '../login/role-select.html';
        return;
    }

    // Get test ID from URL
    const params = new URLSearchParams(window.location.search);
    testId = params.get('testId');

    if (!testId) {
        alert('No test ID provided');
        window.location.href = 'teacher-dashboard.html';
        return;
    }

    await loadActiveStudents();
    isAutoRefreshing = true;
    startAutoRefresh();
});

// Load Active Students
const loadActiveStudents = async () => {
    try {
        const response = await apiCall(`/tests/${testId}/active-students`);
        
        // Update header
        document.getElementById('testTitle').textContent = response.test.testName;
        document.getElementById('testSubtitle').textContent = `Test ID: ${response.test.testId}`;
        document.getElementById('activeCount').textContent = response.activeCount;

        // Update test info
        document.getElementById('testDuration').textContent = `${response.test.duration} min`;
        document.getElementById('testQuestions').textContent = response.test.questionCount;

        // Calculate averages
        let avgProgress = 0;
        let cheatAlerts = 0;
        
        if (response.activeStudents.length > 0) {
            avgProgress = Math.round(
                response.activeStudents.reduce((sum, s) => sum + s.progress, 0) / response.activeStudents.length
            );
            cheatAlerts = response.activeStudents.filter(s => s.cheatLevel !== 'none').length;
        }

        document.getElementById('avgProgress').textContent = `${avgProgress}%`;
        document.getElementById('cheatAlerts').textContent = cheatAlerts;

        // Display students
        displayStudents(response.activeStudents);

    } catch (error) {
        console.error('Failed to load active students:', error);
        document.getElementById('studentsContainer').innerHTML = `
            <div class="col-span-full glass-white p-12 text-center">
                <i class="fas fa-exclamation-triangle text-6xl text-red-500 mb-4"></i>
                <h3 class="text-2xl font-bold text-gray-800 mb-2">Failed to load data</h3>
                <p class="text-gray-600 mb-4">${escapeHtml(error.message)}</p>
                <button onclick="loadActiveStudents()" class="px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700">
                    <i class="fas fa-redo mr-2"></i>Retry
                </button>
            </div>
        `;
    }
};

// Display Students
const displayStudents = (students) => {
    const container = document.getElementById('studentsContainer');
    
    if (students.length === 0) {
        container.innerHTML = `
            <div class="col-span-full glass-white p-12 text-center">
                <i class="fas fa-users text-6xl text-gray-400 mb-4"></i>
                <h3 class="text-2xl font-bold text-gray-800 mb-2">No active students</h3>
                <p class="text-gray-600">No one is currently taking this test</p>
            </div>
        `;
        return;
    }

    container.innerHTML = students.map(student => createStudentCard(student)).join('');
};

// Create Student Card
const createStudentCard = (student) => {
    const cheatBadgeColor = 
        student.cheatLevel === 'high' ? 'cheat-badge-high' :
        student.cheatLevel === 'medium' ? 'cheat-badge-medium' :
        student.cheatLevel === 'low' ? 'cheat-badge-low' : 'cheat-badge-none';

    const timeRemainingDisplay = formatTime(student.timeRemaining);
    const timeElapsedDisplay = formatTime(student.timeElapsed);

    return `
        <div class="student-card glass-white rounded-xl p-6">
            <!-- Student Header -->
            <div class="flex items-center justify-between mb-4">
                <div class="flex items-center space-x-3">
                    <div class="w-12 h-12 bg-gradient-to-br from-purple-400 to-pink-400 rounded-full flex items-center justify-center text-white font-bold text-lg">
                        ${student.student.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                        <h3 class="font-bold text-gray-800">${student.student.name}</h3>
                        <p class="text-sm text-gray-600">${student.student.qgxId}</p>
                    </div>
                </div>
                <span class="px-3 py-1 rounded-full text-xs font-semibold ${cheatBadgeColor}">
                    ${student.cheatLevel.toUpperCase()}
                </span>
            </div>

            <!-- Progress Circle -->
            <div class="flex items-center justify-center mb-4">
                <div class="relative w-32 h-32">
                    <svg class="w-32 h-32">
                        <circle class="text-gray-200" stroke-width="8" stroke="currentColor" fill="transparent" r="56" cx="64" cy="64"/>
                        <circle class="text-purple-600 progress-ring" stroke-width="8" stroke="currentColor" fill="transparent" r="56" cx="64" cy="64" 
                                stroke-dasharray="${2 * Math.PI * 56}" 
                                stroke-dashoffset="${2 * Math.PI * 56 * (1 - student.progress / 100)}"
                                style="transition: stroke-dashoffset 0.5s ease;"/>
                    </svg>
                    <div class="absolute inset-0 flex items-center justify-center flex-col">
                        <p class="text-2xl font-bold text-gray-800">${student.progress}%</p>
                        <p class="text-xs text-gray-600">Progress</p>
                    </div>
                </div>
            </div>

            <!-- Stats Grid -->
            <div class="grid grid-cols-2 gap-3 mb-4">
                <div class="bg-blue-50 rounded-lg p-3 text-center">
                    <p class="text-xs text-gray-600 mb-1">Answered</p>
                    <p class="text-lg font-bold text-blue-600">${student.answeredQuestions}/${student.totalQuestions}</p>
                </div>
                <div class="bg-green-50 rounded-lg p-3 text-center">
                    <p class="text-xs text-gray-600 mb-1">Time Left</p>
                    <p class="text-lg font-bold text-green-600">${timeRemainingDisplay}</p>
                </div>
            </div>

            <!-- Anti-Cheat Indicators -->
            <div class="border-t border-gray-200 pt-4 space-y-2">
                <div class="flex items-center justify-between">
                    <span class="text-sm text-gray-600"><i class="fas fa-desktop mr-2"></i>Tab Switches</span>
                    <span class="font-semibold ${student.tabSwitches > 3 ? 'text-red-600' : 'text-gray-800'}">${student.tabSwitches}</span>
                </div>
                <div class="flex items-center justify-between">
                    <span class="text-sm text-gray-600"><i class="fas fa-expand mr-2"></i>Fullscreen Exits</span>
                    <span class="font-semibold ${student.fullscreenExits > 2 ? 'text-red-600' : 'text-gray-800'}">${student.fullscreenExits}</span>
                </div>
                <div class="flex items-center justify-between">
                    <span class="text-sm text-gray-600"><i class="fas fa-shield-alt mr-2"></i>Integrity Score</span>
                    <span class="font-semibold ${student.antiCheatScore < 50 ? 'text-red-600' : student.antiCheatScore < 80 ? 'text-yellow-600' : 'text-green-600'}">${student.antiCheatScore}%</span>
                </div>
            </div>

            <!-- Action Button -->
            <button onclick="viewAttempt('${student.attemptId}')" class="w-full mt-4 px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white rounded-lg hover:shadow-lg transition">
                <i class="fas fa-eye mr-2"></i>View Attempt
            </button>
        </div>
    `;
};

// Format Time
const formatTime = (minutes) => {
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hrs > 0) {
        return `${hrs}h ${mins}m`;
    }
    return `${mins}m`;
};

// View Attempt
const viewAttempt = (attemptId) => {
    // In future, could show detailed view
    alert(`Viewing attempt: ${attemptId}\n(Detailed view coming soon)`);
};

// Refresh Data
const refreshData = async () => {
    await loadActiveStudents();
};

// Auto Refresh Toggle
const toggleAutoRefresh = () => {
    isAutoRefreshing = !isAutoRefreshing;
    const btn = document.getElementById('autoRefreshBtn');
    
    if (isAutoRefreshing) {
        btn.innerHTML = '<i class="fas fa-pause mr-2"></i>Pause';
        btn.classList.remove('bg-green-600', 'hover:bg-green-700');
        btn.classList.add('bg-yellow-600', 'hover:bg-yellow-700');
        startAutoRefresh();
    } else {
        btn.innerHTML = '<i class="fas fa-play mr-2"></i>Auto-Refresh';
        btn.classList.remove('bg-yellow-600', 'hover:bg-yellow-700');
        btn.classList.add('bg-green-600', 'hover:bg-green-700');
        stopAutoRefresh();
    }
};

// Start Auto Refresh
const startAutoRefresh = () => {
    if (autoRefreshInterval) clearInterval(autoRefreshInterval);
    autoRefreshInterval = setInterval(() => {
        if (isAutoRefreshing) {
            loadActiveStudents();
        }
    }, 10000); // Refresh every 10 seconds
};

// Stop Auto Refresh
const stopAutoRefresh = () => {
    if (autoRefreshInterval) {
        clearInterval(autoRefreshInterval);
        autoRefreshInterval = null;
    }
};

// Go Back
const goBack = () => {
    window.location.href = `test-details.html?testId=${testId}`;
};

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    stopAutoRefresh();
});
