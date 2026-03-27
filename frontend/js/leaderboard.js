
let allRankings = [];
let tests = [];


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


// Navigate to Dashboard based on user role
const goToDashboard = () => {
    try {
        const token = getAuthToken();
        if (!token) {
            window.location.href = '../login/role-select.html';
            return;
        }

        // Decode JWT token (simple base64 decode of payload)
        const payload = JSON.parse(atob(token.split('.')[1]));
        const role = payload.role;

        if (role === 'teacher') {
            window.location.href = '../dashboard/teacher.html';
        } else if (role === 'student') {
            window.location.href = '../dashboard/student.html';
        } else if (role === 'admin') {
            window.location.href = '../dashboard/admin.html';
        } else {
            window.location.href = '../dashboard.html';
        }
    } catch (error) {
        console.error('Failed to decode token:', error);
        window.location.href = '../login/role-select.html';
    }
};

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    if (!getAuthToken()) {
        window.location.href = '../login/role-select.html';
        return;
    }

    await loadTests();
    await loadLeaderboard();

    // Setup scope filter listener
    document.getElementById('scopeFilter').addEventListener('change', (e) => {
        const testDiv = document.getElementById('testSelectorDiv');
        if (e.target.value === 'test') {
            testDiv.classList.remove('hidden');
        } else {
            testDiv.classList.add('hidden');
        }
    });
});

// Load Tests (for test-specific leaderboard)
const loadTests = async () => {
    try {
        const response = await apiCall('/tests/teacher/my-tests');
        tests = response.tests || [];
        
        const selector = document.getElementById('testSelector');
        selector.innerHTML = '<option value="">Select a test...</option>' + 
            tests.map(test => `<option value="${test._id}">${test.testName}</option>`).join('');
    } catch (error) {
        console.error('Failed to load tests:', error);
    }
};

// Load Leaderboard
const loadLeaderboard = async () => {
    const scope = document.getElementById('scopeFilter').value;
    const testId = document.getElementById('testSelector').value;
    const timePeriod = document.getElementById('timePeriod').value;

    try {
        let endpoint = '/leaderboard/xp';
        
        if (scope === 'test' && testId) {
            endpoint = `/leaderboard/tests/${testId}`;
        }

        // Add time period query param
        if (timePeriod !== 'all') {
            endpoint += `?period=${timePeriod}`;
        }

        const response = await apiCall(endpoint);
        allRankings = response.leaderboard || [];

        displayPodium(allRankings.slice(0, 3));
        displayRankings(allRankings);
    } catch (error) {
        console.error('Failed to load leaderboard:', error);
        document.getElementById('rankingsContainer').innerHTML = 
            '<p class="text-center text-red-600">Failed to load leaderboard</p>';
    }
};

// Display Podium (Top 3)
const displayPodium = (topThree) => {
    const positions = [1, 0, 2]; // Order: 2nd, 1st, 3rd
    const rankIds = ['rank2', 'rank1', 'rank3'];

    positions.forEach((index, i) => {
        const student = topThree[index];
        const element = document.getElementById(rankIds[i]);

        if (student) {
            const level = calculateLevel(student.xp || 0);
            element.innerHTML = `
                <div class="flex justify-center mb-4">
                    <i class="fas fa-crown ${i === 1 ? 'crown-gold badge-pulse text-7xl' : i === 0 ? 'crown-silver text-6xl' : 'crown-bronze text-6xl'}"></i>
                </div>
                <div class="w-${i === 1 ? '32' : '24'} h-${i === 1 ? '32' : '24'} mx-auto bg-gradient-to-br ${
                    i === 1 ? 'from-yellow-400 to-yellow-600' : i === 0 ? 'from-gray-300 to-gray-500' : 'from-orange-400 to-orange-600'
                } rounded-full flex items-center justify-center mb-4 shadow-${i === 1 ? '2xl' : 'xl'} cursor-pointer" onclick="viewProfile('${student.studentId?._id || student._id}')">
                    <i class="fas fa-user text-${i === 1 ? '5xl' : '4xl'} text-white"></i>
                </div>
                <h3 class="text-${i === 1 ? '2xl' : 'xl'} font-bold text-gray-800 mb-1">${student.studentId?.name || student.name || 'Unknown'}</h3>
                <p class="text-gray-600 ${i === 1 ? 'mb-4' : 'text-sm mb-4'}">${student.studentId?.email || student.email || '-'}</p>
                <div class="bg-${i === 1 ? 'yellow' : i === 0 ? 'gray' : 'orange'}-100 rounded-full px-${i === 1 ? '8' : '6'} py-${i === 1 ? '3' : '2'} mb-3">
                    <span class="text-${i === 1 ? '4xl' : '3xl'} font-bold text-${i === 1 ? 'yellow' : i === 0 ? 'gray' : 'orange'}-700">${student.xp || 0}</span>
                    <span class="text-sm text-${i === 1 ? 'yellow' : i === 0 ? 'gray' : 'orange'}-600 ml-2">XP</span>
                </div>
                <div class="text-sm text-gray-600">
                    <div class="flex justify-between mb-1">
                        <span>Level ${level}</span>
                        <span class="${i === 1 ? 'text-yellow-600 font-bold' : ''}">Rank #${index + 1}</span>
                    </div>
                </div>
            `;
        } else {
            element.innerHTML = `
                <div class="flex justify-center mb-4">
                    <i class="fas fa-crown text-gray-300 text-6xl"></i>
                </div>
                <div class="w-24 h-24 mx-auto bg-gray-200 rounded-full flex items-center justify-center mb-4">
                    <i class="fas fa-user text-4xl text-gray-400"></i>
                </div>
                <h3 class="text-xl font-bold text-gray-400 mb-1">No Data</h3>
                <p class="text-gray-400 text-sm">-</p>
            `;
        }
    });
};

// Display Rankings
const displayRankings = (rankings) => {
    const container = document.getElementById('rankingsContainer');
    const emptyState = document.getElementById('emptyState');

    if (!rankings || rankings.length === 0) {
        container.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');
    
    container.innerHTML = rankings.map((student, index) => {
        const rank = index + 1;
        const level = calculateLevel(student.xp || 0);
        const progress = calculateLevelProgress(student.xp || 0);
        
        return `
            <div class="rank-item border-b border-gray-200 py-4 flex items-center space-x-6" style="animation-delay: ${index * 0.05}s">
                <!-- Rank Badge -->
                <div class="flex-shrink-0 w-16 h-16 rounded-full ${
                    rank === 1 ? 'bg-gradient-to-br from-yellow-400 to-yellow-600' :
                    rank === 2 ? 'bg-gradient-to-br from-gray-300 to-gray-500' :
                    rank === 3 ? 'bg-gradient-to-br from-orange-400 to-orange-600' :
                    'bg-gradient-to-br from-purple-400 to-purple-600'
                } flex items-center justify-center shadow-lg">
                    ${rank <= 3 
                        ? `<i class="fas fa-crown text-2xl text-white"></i>`
                        : `<span class="text-xl font-bold text-white">#${rank}</span>`
                    }
                </div>

                <!-- Student Info -->
                <div class="flex-1 cursor-pointer" onclick="viewProfile('${student.studentId?._id || student._id}')">
                    <h3 class="text-lg font-bold text-gray-800">${student.studentId?.name || student.name || 'Unknown Student'}</h3>
                    <p class="text-sm text-gray-600">${student.studentId?.email || student.email || '-'}</p>
                </div>

                <!-- Level Badge -->
                <div class="flex-shrink-0 px-4 py-2 bg-purple-100 rounded-full">
                    <span class="text-sm font-bold text-purple-700">Level ${level}</span>
                </div>

                <!-- XP Display -->
                <div class="flex-shrink-0 text-right">
                    <div class="text-2xl font-bold text-purple-600">${student.xp || 0}</div>
                    <div class="text-xs text-gray-600">XP</div>
                </div>

                <!-- Stats -->
                <div class="flex-shrink-0 space-y-1 text-sm text-gray-600 w-32">
                    <div class="flex justify-between">
                        <span>Tests:</span>
                        <span class="font-semibold">${student.testsCompleted || 0}</span>
                    </div>
                    <div class="flex justify-between">
                        <span>Avg:</span>
                        <span class="font-semibold ${getScoreColor(student.averageScore || 0)}">${Math.round(student.averageScore || 0)}%</span>
                    </div>
                </div>

                <!-- Progress Bar -->
                <div class="flex-shrink-0 w-48">
                    <div class="text-xs text-gray-600 mb-1">Level Progress</div>
                    <div class="w-full bg-gray-200 rounded-full h-2">
                        <div class="xp-bar h-2 rounded-full" style="width: ${progress}%"></div>
                    </div>
                </div>

                <!-- View Button -->
                <button onclick="viewProfile('${student.studentId?._id || student._id}')" class="flex-shrink-0 px-4 py-2 bg-white border-2 border-purple-600 text-purple-600 rounded-lg hover:bg-purple-600 hover:text-white transition-all font-semibold">
                    View
                </button>
            </div>
        `;
    }).join('');
};

// Filter Leaderboard (Search)
const filterLeaderboard = () => {
    const searchTerm = document.getElementById('searchInput').value.toLowerCase();
    
    if (!searchTerm) {
        displayRankings(allRankings);
        return;
    }

    const filtered = allRankings.filter(student => {
        const name = (student.studentId?.name || student.name || '').toLowerCase();
        const email = (student.studentId?.email || student.email || '').toLowerCase();
        return name.includes(searchTerm) || email.includes(searchTerm);
    });

    displayRankings(filtered);
};

// Calculate Level from XP
const calculateLevel = (xp) => {
    return Math.floor(xp / 1000) + 1;
};

// Calculate Level Progress (percentage)
const calculateLevelProgress = (xp) => {
    const currentLevelXP = xp % 1000;
    return Math.round((currentLevelXP / 1000) * 100);
};

// Get Score Color
const getScoreColor = (score) => {
    if (score >= 90) return 'text-green-600';
    if (score >= 70) return 'text-blue-600';
    if (score >= 50) return 'text-yellow-600';
    return 'text-red-600';
};

// Refresh Leaderboard
const refreshLeaderboard = () => {
    showToast('Refreshing leaderboard...', 'success');
    loadLeaderboard();
};

// View Student Profile
const viewProfile = async (studentId) => {
    if (!studentId) return;

    try {
        const response = await apiCall(`/leaderboard/students/${studentId}/xp`);
        const profile = response.data;

        displayProfileModal(profile);
    } catch (error) {
        console.error('Failed to load profile:', error);
        showToast('Failed to load student profile', 'error');
    }
};

// Display Profile Modal
const displayProfileModal = (profile) => {
    const modal = document.getElementById('profileModal');
    const content = document.getElementById('profileContent');

    const level = calculateLevel(profile.totalXP || 0);
    const progress = calculateLevelProgress(profile.totalXP || 0);

    content.innerHTML = `
        <!-- Student Header -->
        <div class="text-center mb-6">
            <div class="w-32 h-32 mx-auto bg-gradient-to-br from-purple-400 to-purple-600 rounded-full flex items-center justify-center mb-4 shadow-2xl">
                <i class="fas fa-user text-5xl text-white"></i>
            </div>
            <h3 class="text-2xl font-bold text-gray-800 mb-1">${profile.studentId?.name || 'Unknown'}</h3>
            <p class="text-gray-600">${profile.studentId?.email || '-'}</p>
        </div>

        <!-- Stats Grid -->
        <div class="grid grid-cols-3 gap-4 mb-6">
            <div class="bg-purple-50 rounded-lg p-4 text-center">
                <div class="text-3xl font-bold text-purple-600">${profile.totalXP || 0}</div>
                <div class="text-sm text-gray-600">Total XP</div>
            </div>
            <div class="bg-blue-50 rounded-lg p-4 text-center">
                <div class="text-3xl font-bold text-blue-600">${level}</div>
                <div class="text-sm text-gray-600">Level</div>
            </div>
            <div class="bg-green-50 rounded-lg p-4 text-center">
                <div class="text-3xl font-bold text-green-600">${profile.testsCompleted || 0}</div>
                <div class="text-sm text-gray-600">Tests Done</div>
            </div>
        </div>

        <!-- Level Progress -->
        <div class="mb-6">
            <div class="flex justify-between text-sm text-gray-600 mb-2">
                <span>Level ${level} Progress</span>
                <span>${progress}%</span>
            </div>
            <div class="w-full bg-gray-200 rounded-full h-3">
                <div class="xp-bar h-3 rounded-full" style="width: ${progress}%"></div>
            </div>
            <div class="text-xs text-gray-500 mt-1 text-center">
                ${(profile.totalXP || 0) % 1000} / 1000 XP to Level ${level + 1}
            </div>
        </div>

        <!-- Performance Stats -->
        <div class="bg-gray-50 rounded-lg p-4 mb-6">
            <h4 class="font-bold text-gray-800 mb-3">Performance</h4>
            <div class="space-y-2">
                <div class="flex justify-between">
                    <span class="text-gray-600">Average Score:</span>
                    <span class="font-bold ${getScoreColor(profile.averageScore || 0)}">${Math.round(profile.averageScore || 0)}%</span>
                </div>
                <div class="flex justify-between">
                    <span class="text-gray-600">Tests Completed:</span>
                    <span class="font-bold text-gray-800">${profile.testsCompleted || 0}</span>
                </div>
                <div class="flex justify-between">
                    <span class="text-gray-600">Current Rank:</span>
                    <span class="font-bold text-purple-600">#${profile.rank || '-'}</span>
                </div>
            </div>
        </div>

        <!-- Recent Activity -->
        ${profile.recentTests && profile.recentTests.length > 0 ? `
            <div>
                <h4 class="font-bold text-gray-800 mb-3">Recent Tests</h4>
                <div class="space-y-2">
                    ${profile.recentTests.slice(0, 5).map(test => `
                        <div class="bg-white border border-gray-200 rounded-lg p-3">
                            <div class="flex justify-between items-center">
                                <div>
                                    <div class="font-semibold text-gray-800">${test.testId?.testName || 'Test'}</div>
                                    <div class="text-xs text-gray-500">${new Date(test.submittedAt).toLocaleDateString()}</div>
                                </div>
                                <div class="text-right">
                                    <div class="text-lg font-bold ${getScoreColor(test.percentage)}">${Math.round(test.percentage)}%</div>
                                    <div class="text-xs text-purple-600">+${test.xpAwarded || 0} XP</div>
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : '<p class="text-gray-500 text-center">No recent activity</p>'}

        <!-- Close Button -->
        <div class="mt-6 text-center">
            <button onclick="closeProfileModal()" class="px-8 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-all shadow-lg font-semibold">
                Close
            </button>
        </div>
    `;

    modal.classList.remove('hidden');
};

// Close Profile Modal
const closeProfileModal = () => {
    document.getElementById('profileModal').classList.add('hidden');
};

// Close modal on outside click
document.addEventListener('click', (e) => {
    const modal = document.getElementById('profileModal');
    if (e.target === modal) {
        closeProfileModal();
    }
});
