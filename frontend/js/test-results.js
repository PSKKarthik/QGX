
let attemptId = '';
let attempt = null;
let reviewQuestions = [];  // Store questions from review response

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    if (!getAuthToken()) {
        window.location.href = '../login/role-select.html';
        return;
    }

    // Get attemptId from URL
    const params = new URLSearchParams(window.location.search);
    attemptId = params.get('attemptId');

    if (!attemptId) {
        alert('No attempt ID provided');
        window.location.href = 'student-tests.html';
        return;
    }

    await loadResults();
});

// Load Results
const loadResults = async () => {
    try {
        const response = await apiCall(`/attempts/${attemptId}/review`);
        attempt = response.attempt;
        reviewQuestions = response.questions || [];
        
        displayResults();
        celebrateIfHighScore();
    } catch (error) {
        console.error('Failed to load results:', error);
        window.location.href = 'student-tests.html';
    }
};

// Display Results
const displayResults = () => {
    // Score data from review endpoint (no testId object available)
    const scorePercentage = Math.round(attempt.scorePercent || 0);
    const marksObtained = attempt.totalScore || 0;
    const totalMarks = attempt.maxScore || 0;
    
    // Basic Info - use attemptId since test name not in review response
    document.getElementById('testName').textContent = `Attempt ${attempt.attemptId}`;
    
    document.getElementById('scoreObtained').textContent = marksObtained;
    document.getElementById('totalMarks').textContent = totalMarks;
    
    // Animate score percentage
    animateScore(scorePercentage);
    
    // Grade
    const grade = getGrade(scorePercentage);
    document.getElementById('grade').textContent = grade.text;
    document.getElementById('resultTitle').textContent = grade.title;
    document.getElementById('resultEmoji').textContent = grade.emoji;
    
    // Compute question stats from reviewQuestions
    const correctAnswers = reviewQuestions.filter(q => q.isCorrect === true).length;
    const incorrectAnswers = reviewQuestions.filter(q => q.isCorrect === false && q.studentAnswer != null).length;
    const unansweredQuestions = reviewQuestions.filter(q => q.studentAnswer == null || q.studentAnswer === undefined).length;
    const totalQuestions = reviewQuestions.length;
    
    // Stats
    document.getElementById('xpEarned').textContent = attempt.xpAwarded || 0;
    document.getElementById('rank').textContent = attempt.rank ? `#${attempt.rank}` : 'N/A';
    
    // Time Taken
    const timeTaken = calculateTimeTaken();
    document.getElementById('timeTaken').textContent = timeTaken;
    
    // Accuracy
    const accuracy = totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : 0;
    document.getElementById('accuracy').textContent = `${accuracy}%`;
    
    // Question Breakdown
    document.getElementById('correctCount').textContent = correctAnswers;
    document.getElementById('incorrectCount').textContent = incorrectAnswers;
    document.getElementById('unansweredCount').textContent = unansweredQuestions;
    
    // Animate counts
    animateValue('xpEarned', 0, attempt.xpAwarded || 0, 1500);
    animateValue('correctCount', 0, correctAnswers, 1000);
    animateValue('incorrectCount', 0, incorrectAnswers, 1000);
    animateValue('unansweredCount', 0, unansweredQuestions, 1000);

    // Show certificate button for passing attempts
    if (attempt.isPassed || (attempt.scorePercent || 0) >= 40) {
        const certBtn = document.getElementById('certBtn');
        if (certBtn) certBtn.classList.remove('hidden');
    }

    // Display Questions
    displayQuestions();
};

// Animate Score
const animateScore = (targetPercentage) => {
    const circle = document.getElementById('progressCircle');
    const scoreText = document.getElementById('scorePercentage');
    
    const circumference = 2 * Math.PI * 90; // radius = 90
    const offset = circumference - (targetPercentage / 100) * circumference;
    
    setTimeout(() => {
        circle.style.strokeDashoffset = offset;
    }, 300);
    
    // Animate number
    let current = 0;
    const increment = targetPercentage / 60;
    const timer = setInterval(() => {
        current += increment;
        if (current >= targetPercentage) {
            current = targetPercentage;
            clearInterval(timer);
        }
        scoreText.textContent = `${Math.round(current)}%`;
    }, 25);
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

// Get Grade
const getGrade = (percentage) => {
    if (percentage >= 90) return { text: 'Excellent! Grade A+', title: 'Outstanding Performance!', emoji: '🎉' };
    if (percentage >= 80) return { text: 'Great! Grade A', title: 'Great Job!', emoji: '🌟' };
    if (percentage >= 70) return { text: 'Good! Grade B', title: 'Well Done!', emoji: '👏' };
    if (percentage >= 60) return { text: 'Satisfactory! Grade C', title: 'Good Effort!', emoji: '👍' };
    if (percentage >= 50) return { text: 'Pass! Grade D', title: 'You Passed!', emoji: '✅' };
    return { text: 'Failed! Grade F', title: 'Keep Trying!', emoji: '💪' };
};

// Calculate Time Taken
const calculateTimeTaken = () => {
    // Use timeSpentSeconds from review response
    if (attempt.timeSpentSeconds) {
        const minutes = Math.floor(attempt.timeSpentSeconds / 60);
        const seconds = attempt.timeSpentSeconds % 60;
        return `${minutes}m ${seconds}s`;
    }
    return 'N/A';
};

// Display Questions
const displayQuestions = () => {
    const container = document.getElementById('questionsList');
    
    container.innerHTML = reviewQuestions.map((question, index) => {
        const isCorrect = question.isCorrect === true;
        const isAnswered = question.studentAnswer !== null && question.studentAnswer !== undefined;
        
        let statusBadge = '';
        let statusColor = '';
        
        if (!isAnswered) {
            statusBadge = '<span class="bg-gray-100 text-gray-800 px-3 py-1 rounded-full text-xs font-semibold">Not Answered</span>';
            statusColor = 'border-gray-300';
        } else if (isCorrect) {
            statusBadge = '<span class="bg-green-100 text-green-800 px-3 py-1 rounded-full text-xs font-semibold"><i class="fas fa-check mr-1"></i>Correct</span>';
            statusColor = 'border-green-300 bg-green-50';
        } else {
            statusBadge = '<span class="bg-red-100 text-red-800 px-3 py-1 rounded-full text-xs font-semibold"><i class="fas fa-times mr-1"></i>Incorrect</span>';
            statusColor = 'border-red-300 bg-red-50';
        }
        
        return `
            <div class="border-2 ${statusColor} rounded-lg p-4">
                <div class="flex items-start justify-between mb-2">
                    <div class="flex-1">
                        <span class="text-sm font-semibold text-gray-600">Q${index + 1}.</span>
                        <span class="text-gray-800 font-medium ml-2">${escapeHtml(question.questionText)}</span>
                    </div>
                    <div class="flex items-center space-x-2 ml-4">
                        ${statusBadge}
                        <span class="text-sm font-semibold text-gray-600">${Number(question.marks)} marks</span>
                    </div>
                </div>
                
                ${question.marksAwarded !== undefined ? `
                    <div class="mt-2 text-sm">
                        <span class="font-semibold text-purple-600">Score: ${Number(question.marksAwarded)} / ${Number(question.marks)}</span>
                    </div>
                ` : ''}
                
                ${question.teacherFeedback ? `
                    <div class="mt-3 p-3 bg-blue-50 border border-blue-200 rounded">
                        <p class="text-sm text-blue-800"><i class="fas fa-comment mr-2"></i>${escapeHtml(question.teacherFeedback)}</p>
                    </div>
                ` : ''}

                ${!isCorrect && isAnswered ? `
                    <button onclick="explainAnswer('${question._id}')"
                            class="mt-3 px-4 py-2 bg-purple-100 text-purple-700 rounded-lg text-sm font-semibold hover:bg-purple-200 transition-all flex items-center gap-2">
                        <i class="fas fa-robot"></i> Why was I wrong? (AI Explain)
                    </button>
                ` : ''}
            </div>
        `;
    }).join('');
};

// Celebrate High Score
const celebrateIfHighScore = () => {
    const scorePercentage = attempt.scorePercent || 0;
    
    if (scorePercentage >= 80) {
        setTimeout(() => {
            confetti({
                particleCount: 100,
                spread: 70,
                origin: { y: 0.6 }
            });
        }, 1000);
        
        // Additional bursts
        setTimeout(() => {
            confetti({
                particleCount: 50,
                angle: 60,
                spread: 55,
                origin: { x: 0 }
            });
            confetti({
                particleCount: 50,
                angle: 120,
                spread: 55,
                origin: { x: 1 }
            });
        }, 1500);
    }
};

// Navigation
const viewLeaderboard = () => {
    window.location.href = `../leaderboard.html?attemptId=${attemptId}`;
};

const backToTests = () => {
    window.location.href = 'student-tests.html';
};

// AI Explanation for wrong answers
const explainAnswer = async (questionId) => {    const modal = document.getElementById('explainModal');
    const content = document.getElementById('explainContent');
    content.innerHTML = `
        <div class="flex flex-col items-center py-8">
            <i class="fas fa-robot text-5xl text-purple-500 mb-4" style="animation: bounce 1s infinite;"></i>
            <p class="text-gray-600 font-medium">AI is generating explanation...</p>
        </div>`;
    modal.classList.remove('hidden');

    try {
        const response = await apiCall('/ai/explain-answer', 'POST', { questionId });
        content.innerHTML = `
            <div class="space-y-4">
                <div class="p-4 bg-purple-50 border border-purple-200 rounded-lg">
                    <h4 class="font-semibold text-purple-800 mb-2">
                        <i class="fas fa-graduation-cap mr-2"></i>Explanation
                    </h4>
                    <p class="text-gray-700">${escapeHtml(response.explanation)}</p>
                </div>
                ${response.tip ? `
                <div class="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                    <h4 class="font-semibold text-blue-800 mb-2">
                        <i class="fas fa-lightbulb mr-2"></i>Study Tip
                    </h4>
                    <p class="text-gray-700">${escapeHtml(response.tip)}</p>
                </div>` : ''}
                ${response.correctAnswerSummary ? `
                <div class="p-3 bg-green-50 border border-green-200 rounded-lg">
                    <p class="text-sm text-green-800"><i class="fas fa-check-circle mr-2"></i><strong>Correct Answer:</strong> ${escapeHtml(response.correctAnswerSummary)}</p>
                </div>` : ''}
            </div>`;
    } catch (e) {
        content.innerHTML = `<p class="text-red-600 text-center py-4"><i class="fas fa-exclamation-circle mr-2"></i>Failed to get explanation. Please try again.</p>`;
    }
};
window.explainAnswer = explainAnswer;

// Download completion certificate
const downloadCertificate = async () => {
    try {
        showToast('Generating certificate...', 'info');
        const token = getAuthToken();
        const response = await fetch(`${API_URL}/attempts/${attemptId}/certificate`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!response.ok) {
            const data = await response.json();
            showToast(data.message || 'Failed to generate certificate', 'error');
            return;
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `certificate-${attemptId}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    } catch (e) {
        showToast('Failed to download certificate', 'error');
    }
};
window.downloadCertificate = downloadCertificate;
