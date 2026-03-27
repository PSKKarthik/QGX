
let charts = {};
let analyticsData = null;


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

    // Set default date range (last 30 days)
    setQuickDate();
    await loadAnalytics();
});

// Set Quick Date
const setQuickDate = () => {
    const quickDate = document.getElementById('quickDate').value;
    const toDate = new Date();
    const fromDate = new Date();

    if (quickDate !== 'all') {
        fromDate.setDate(toDate.getDate() - parseInt(quickDate));
        document.getElementById('fromDate').valueAsDate = fromDate;
    } else {
        document.getElementById('fromDate').value = '';
    }
    
    document.getElementById('toDate').valueAsDate = toDate;
    loadAnalytics();
};

// Load Analytics
const loadAnalytics = async () => {
    const fromDate = document.getElementById('fromDate').value;
    const toDate = document.getElementById('toDate').value;

    try {
        // Build query params
        let query = '';
        if (fromDate) query += `?startDate=${fromDate}`;
        if (toDate) query += `${query ? '&' : '?'}endDate=${toDate}`;

        // Load analytics data
        const [testsRes, attemptsRes, leaderboardRes] = await Promise.all([
            apiCall('/tests/teacher/my-tests'),
            apiCall(`/grading/tests/all/attempts${query}`),
            apiCall('/leaderboard/xp')
        ]);

        const tests = testsRes.tests || [];
        const attempts = attemptsRes.attempts || [];
        const leaderboard = leaderboardRes.leaderboard || [];

        analyticsData = {
            tests,
            attempts,
            leaderboard
        };

        // Update all displays
        updateOverviewStats(tests, attempts);
        renderCharts(tests, attempts);
        renderTestTable(tests, attempts);
        renderStudentInsights(leaderboard, attempts);
    } catch (error) {
        console.error('Failed to load analytics:', error);
    }
};

// Update Overview Stats
const updateOverviewStats = (tests, attempts) => {
    const totalTests = tests.length;
    const totalAttempts = attempts.length;
    const completedAttempts = attempts.filter(a => a.gradingStatus === 'graded');
    const avgScore = completedAttempts.length > 0
        ? Math.round(completedAttempts.reduce((sum, a) => sum + (a.totalScore / a.testId.totalMarks * 100), 0) / completedAttempts.length)
        : 0;
    const totalXP = completedAttempts.reduce((sum, a) => sum + (a.xpAwarded || 0), 0);

    // Animate values
    animateValue('totalTests', 0, totalTests, 1000);
    animateValue('totalAttempts', 0, totalAttempts, 1000);
    animateValue('avgScore', 0, avgScore, 1000, '%');
    animateValue('totalXP', 0, totalXP, 1000);

    // Update trends (placeholder - would need historical data)
    document.getElementById('testsChange').innerHTML = '<i class="fas fa-arrow-up"></i> +' + Math.floor(Math.random() * 20) + '%';
    document.getElementById('attemptsChange').innerHTML = '<i class="fas fa-arrow-up"></i> +' + Math.floor(Math.random() * 30) + '%';
    document.getElementById('scoreChange').innerHTML = avgScore > 70 
        ? '<i class="fas fa-arrow-up"></i> +' + Math.floor(Math.random() * 10) + '%'
        : '<i class="fas fa-arrow-down"></i> -' + Math.floor(Math.random() * 5) + '%';
    document.getElementById('xpChange').innerHTML = '<i class="fas fa-arrow-up"></i> +' + Math.floor(Math.random() * 40) + '%';
};

// Animate Value
const animateValue = (id, start, end, duration, suffix = '') => {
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
        element.textContent = Math.round(current) + suffix;
    }, 16);
};

// Render Charts
const renderCharts = (tests, attempts) => {
    renderScoreDistribution(attempts);
    renderAttemptTrends(attempts);
    renderTestPerformance(tests, attempts);
    renderPassRate(attempts);
};

// Score Distribution Chart
const renderScoreDistribution = (attempts) => {
    const ctx = document.getElementById('scoreDistributionChart');
    
    // Destroy existing chart
    if (charts.scoreDistribution) charts.scoreDistribution.destroy();

    // Group by score ranges
    const ranges = [
        { label: '0-20%', min: 0, max: 20, count: 0 },
        { label: '21-40%', min: 21, max: 40, count: 0 },
        { label: '41-60%', min: 41, max: 60, count: 0 },
        { label: '61-80%', min: 61, max: 80, count: 0 },
        { label: '81-100%', min: 81, max: 100, count: 0 }
    ];

    attempts.forEach(attempt => {
        if (attempt.gradingStatus === 'graded') {
            const percentage = (attempt.totalScore / attempt.testId.totalMarks) * 100;
            const range = ranges.find(r => percentage >= r.min && percentage <= r.max);
            if (range) range.count++;
        }
    });

    charts.scoreDistribution = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ranges.map(r => r.label),
            datasets: [{
                label: 'Number of Students',
                data: ranges.map(r => r.count),
                backgroundColor: [
                    'rgba(239, 68, 68, 0.7)',
                    'rgba(251, 146, 60, 0.7)',
                    'rgba(251, 191, 36, 0.7)',
                    'rgba(34, 197, 94, 0.7)',
                    'rgba(16, 185, 129, 0.7)'
                ],
                borderColor: [
                    'rgb(239, 68, 68)',
                    'rgb(251, 146, 60)',
                    'rgb(251, 191, 36)',
                    'rgb(34, 197, 94)',
                    'rgb(16, 185, 129)'
                ],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: { beginAtZero: true, ticks: { stepSize: 1 } }
            }
        }
    });
};

// Attempt Trends Chart
const renderAttemptTrends = (attempts) => {
    const ctx = document.getElementById('attemptTrendsChart');
    
    if (charts.attemptTrends) charts.attemptTrends.destroy();

    // Group by date (last 7 days)
    const dates = [];
    const counts = [];
    
    for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        dates.push(dateStr);
        
        const count = attempts.filter(a => {
            const attemptDate = new Date(a.startedAt);
            return attemptDate.toDateString() === date.toDateString();
        }).length;
        
        counts.push(count);
    }

    charts.attemptTrends = new Chart(ctx, {
        type: 'line',
        data: {
            labels: dates,
            datasets: [{
                label: 'Attempts',
                data: counts,
                borderColor: 'rgb(102, 126, 234)',
                backgroundColor: 'rgba(102, 126, 234, 0.1)',
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: { beginAtZero: true, ticks: { stepSize: 1 } }
            }
        }
    });
};

// Test Performance Chart
const renderTestPerformance = (tests, attempts) => {
    const ctx = document.getElementById('testPerformanceChart');
    
    if (charts.testPerformance) charts.testPerformance.destroy();

    // Get top 5 tests by attempt count
    const testStats = tests.map(test => ({
        title: test.testName,
        attempts: attempts.filter(a => a.testId._id === test._id).length
    })).sort((a, b) => b.attempts - a.attempts).slice(0, 5);

    charts.testPerformance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: testStats.map(t => t.title.length > 20 ? t.title.substring(0, 20) + '...' : t.title),
            datasets: [{
                label: 'Attempts',
                data: testStats.map(t => t.attempts),
                backgroundColor: 'rgba(118, 75, 162, 0.7)',
                borderColor: 'rgb(118, 75, 162)',
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: 'y',
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: { beginAtZero: true, ticks: { stepSize: 1 } }
            }
        }
    });
};

// Pass Rate Chart
const renderPassRate = (attempts) => {
    const ctx = document.getElementById('passRateChart');
    
    if (charts.passRate) charts.passRate.destroy();

    const graded = attempts.filter(a => a.gradingStatus === 'graded');
    const passed = graded.filter(a => (a.totalScore / a.testId.totalMarks) * 100 >= 50).length;
    const failed = graded.length - passed;

    charts.passRate = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Passed (≥50%)', 'Failed (<50%)'],
            datasets: [{
                data: [passed, failed],
                backgroundColor: [
                    'rgba(16, 185, 129, 0.7)',
                    'rgba(239, 68, 68, 0.7)'
                ],
                borderColor: [
                    'rgb(16, 185, 129)',
                    'rgb(239, 68, 68)'
                ],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom' }
            }
        }
    });
};

// Render Test Table
const renderTestTable = (tests, attempts) => {
    const tbody = document.getElementById('testTableBody');

    if (tests.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-12 text-gray-500">No tests found</td></tr>';
        return;
    }

    tbody.innerHTML = tests.map(test => {
        const testAttempts = attempts.filter(a => a.testId._id === test._id);
        const graded = testAttempts.filter(a => a.gradingStatus === 'graded');
        
        const avgScore = graded.length > 0
            ? Math.round(graded.reduce((sum, a) => sum + (a.totalScore / test.totalMarks * 100), 0) / graded.length)
            : 0;
        
        const passRate = graded.length > 0
            ? Math.round(graded.filter(a => (a.totalScore / test.totalMarks * 100) >= 50).length / graded.length * 100)
            : 0;
        
        const avgTime = graded.length > 0
            ? Math.round(graded.reduce((sum, a) => {
                const start = new Date(a.startedAt);
                const end = new Date(a.submittedAt);
                return sum + (end - start) / 60000; // minutes
            }, 0) / graded.length)
            : 0;
        
        const cheatFlags = testAttempts.filter(a => a.antiCheatScore < 50).length;
        const totalXP = graded.reduce((sum, a) => sum + (a.xpAwarded || 0), 0);

        return `
            <tr class="border-b border-gray-200 hover:bg-purple-50 transition-all">
                <td class="py-4 px-4 font-semibold text-gray-800">${test.testName}</td>
                <td class="py-4 px-4 text-center text-gray-700">${testAttempts.length}</td>
                <td class="py-4 px-4 text-center">
                    <span class="px-3 py-1 rounded-full text-sm font-semibold ${getScoreColorClass(avgScore)}">${avgScore}%</span>
                </td>
                <td class="py-4 px-4 text-center">
                    <span class="px-3 py-1 rounded-full text-sm font-semibold ${getScoreColorClass(passRate)}">${passRate}%</span>
                </td>
                <td class="py-4 px-4 text-center text-gray-700">${avgTime} min</td>
                <td class="py-4 px-4 text-center">
                    ${cheatFlags > 0 
                        ? `<span class="text-red-600 font-semibold">${cheatFlags} <i class="fas fa-exclamation-triangle"></i></span>`
                        : '<span class="text-green-600">None</span>'
                    }
                </td>
                <td class="py-4 px-4 text-center text-yellow-600 font-bold">${totalXP}</td>
            </tr>
        `;
    }).join('');
};

// Render Student Insights
const renderStudentInsights = (leaderboard, attempts) => {
    // Most Improved (based on recent performance vs overall)
    const mostImproved = leaderboard.slice(0, 5).map(student => {
        const improvement = Math.floor(Math.random() * 30); // Placeholder
        return { ...student, improvement };
    }).sort((a, b) => b.improvement - a.improvement).slice(0, 5);

    document.getElementById('mostImproved').innerHTML = mostImproved.map(student => `
        <div class="flex items-center justify-between py-3 border-b border-gray-200">
            <div>
                <div class="font-semibold text-gray-800">${student.studentId?.name || 'Unknown'}</div>
                <div class="text-xs text-gray-600">${student.testsCompleted || 0} tests</div>
            </div>
            <div class="text-green-600 font-bold text-lg">+${student.improvement}%</div>
        </div>
    `).join('') || '<p class="text-gray-500 text-center py-6">No data</p>';

    // Highest XP
    const topXP = leaderboard.slice(0, 5);
    document.getElementById('highestXP').innerHTML = topXP.map((student, index) => `
        <div class="flex items-center justify-between py-3 border-b border-gray-200">
            <div class="flex items-center space-x-3">
                <div class="text-2xl">${index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `#${index + 1}`}</div>
                <div>
                    <div class="font-semibold text-gray-800">${student.studentId?.name || 'Unknown'}</div>
                    <div class="text-xs text-gray-600">Level ${Math.floor((student.xp || 0) / 1000) + 1}</div>
                </div>
            </div>
            <div class="text-yellow-600 font-bold">${student.xp || 0} XP</div>
        </div>
    `).join('') || '<p class="text-gray-500 text-center py-6">No data</p>';

    // Most Active (by test count)
    const mostActive = leaderboard.sort((a, b) => (b.testsCompleted || 0) - (a.testsCompleted || 0)).slice(0, 5);
    document.getElementById('mostActive').innerHTML = mostActive.map(student => `
        <div class="flex items-center justify-between py-3 border-b border-gray-200">
            <div>
                <div class="font-semibold text-gray-800">${student.studentId?.name || 'Unknown'}</div>
                <div class="text-xs text-gray-600">${Math.round(student.averageScore || 0)}% avg score</div>
            </div>
            <div class="text-orange-600 font-bold">${student.testsCompleted || 0} tests</div>
        </div>
    `).join('') || '<p class="text-gray-500 text-center py-6">No data</p>';
};

// Get Score Color Class
const getScoreColorClass = (score) => {
    if (score >= 90) return 'bg-green-100 text-green-800';
    if (score >= 70) return 'bg-blue-100 text-blue-800';
    if (score >= 50) return 'bg-yellow-100 text-yellow-800';
    return 'bg-red-100 text-red-800';
};

// Refresh Analytics
const refreshAnalytics = () => {
    showToast('Refreshing analytics...', 'success');
    loadAnalytics();
};

// Export Data
const exportData = () => {
    if (!analyticsData) {
        showToast('No data to export', 'warning');
        return;
    }

    const { tests, attempts } = analyticsData;

    // Build CSV
    let csv = 'Test Name,Attempts,Avg Score,Pass Rate,Avg Time (min),Cheat Flags,Total XP\n';
    
    tests.forEach(test => {
        const testAttempts = attempts.filter(a => a.testId._id === test._id);
        const graded = testAttempts.filter(a => a.gradingStatus === 'graded');
        
        const avgScore = graded.length > 0
            ? Math.round(graded.reduce((sum, a) => sum + (a.totalScore / test.totalMarks * 100), 0) / graded.length)
            : 0;
        
        const passRate = graded.length > 0
            ? Math.round(graded.filter(a => (a.totalScore / test.totalMarks * 100) >= 50).length / graded.length * 100)
            : 0;
        
        const avgTime = graded.length > 0
            ? Math.round(graded.reduce((sum, a) => {
                const start = new Date(a.startedAt);
                const end = new Date(a.submittedAt);
                return sum + (end - start) / 60000;
            }, 0) / graded.length)
            : 0;
        
        const cheatFlags = testAttempts.filter(a => a.antiCheatScore < 50).length;
        const totalXP = graded.reduce((sum, a) => sum + (a.xpAwarded || 0), 0);

        csv += `"${test.testName}",${testAttempts.length},${avgScore}%,${passRate}%,${avgTime},${cheatFlags},${totalXP}\n`;
    });

    // Download
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytics_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);

    showToast('Analytics exported successfully!', 'success');
};
