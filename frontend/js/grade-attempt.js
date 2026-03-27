
let attemptId = '';
let attempt = null;
let questions = [];
let grades = {}; // { questionId: { marks, feedback } }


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

    // Get attemptId from URL
    const params = new URLSearchParams(window.location.search);
    attemptId = params.get('attemptId');

    if (!attemptId) {
        alert('No attempt ID provided');
        window.location.href = 'grading-dashboard.html';
        return;
    }

    await loadAttempt();
});

// Load Attempt
const loadAttempt = async () => {
    try {
        const response = await apiCall(`/grading/attempts/${attemptId}/grade`);
        attempt = response.attempt;
        questions = response.questions || [];

        // Display basic info
        document.getElementById('studentName').textContent = attempt.student?.name || 'Unknown Student';
        document.getElementById('testTitle').textContent = response.test?.testName || 'Test';
        document.getElementById('totalMarks').textContent = response.test?.totalMarks || attempt.maxScore || 0;
        
        // Compute question stats from questions
        const correctCount = questions.filter(q => q.studentAnswer?.isCorrect === true).length;
        const incorrectCount = questions.filter(q => q.studentAnswer?.isCorrect === false && q.studentAnswer?.answer != null).length;
        document.getElementById('correctCount').textContent = correctCount;
        document.getElementById('incorrectCount').textContent = incorrectCount;
        
        updateTotalScore();
        
        // Check anti-cheat
        const cheatScore = attempt.cheatScore != null ? attempt.cheatScore : 100;
        if (cheatScore < 50) {
            document.getElementById('cheatWarning').classList.remove('hidden');
            document.getElementById('cheatDetails').textContent = 
                `Cheat Score: ${cheatScore}% | Tab Switches: ${attempt.tabSwitchCount || 0} | Fullscreen Exits: ${attempt.fullscreenExitCount || 0}`;
        }

        // Display questions
        displayQuestions();
    } catch (error) {
        console.error('Failed to load attempt:', error);
        window.location.href = 'grading-dashboard.html';
    }
};

// Display Questions
const displayQuestions = () => {
    const container = document.getElementById('questionsContainer');
    
    container.innerHTML = questions.map((question, index) => {
        const answer = attempt.answers?.find(a => a.questionId === question._id);
        return createQuestionCard(question, answer, index);
    }).join('');

    // Initialize existing grades
    attempt.answers?.forEach(answer => {
        if (answer.marksAwarded !== undefined) {
            grades[answer.questionId] = {
                marks: answer.marksAwarded,
                feedback: answer.feedback || ''
            };
        }
    });
};

// Create Question Card
const createQuestionCard = (question, answer, index) => {
    const isAnswered = answer && answer.answer !== null && answer.answer !== undefined;
    const isAutoGraded = ['mcq', 'msq', 'tf'].includes(question.type);
    const needsManualGrading = !isAutoGraded && isAnswered;

    let statusBadge = '';
    let statusColor = '';

    if (!isAnswered) {
        statusBadge = '<span class="bg-gray-100 text-gray-800 px-3 py-1 rounded-full text-sm font-semibold">Not Answered</span>';
        statusColor = 'border-gray-300';
    } else if (answer.isCorrect) {
        statusBadge = '<span class="bg-green-100 text-green-800 px-3 py-1 rounded-full text-sm font-semibold"><i class="fas fa-check mr-1"></i>Correct</span>';
        statusColor = 'border-green-300';
    } else if (isAutoGraded) {
        statusBadge = '<span class="bg-red-100 text-red-800 px-3 py-1 rounded-full text-sm font-semibold"><i class="fas fa-times mr-1"></i>Incorrect</span>';
        statusColor = 'border-red-300';
    } else {
        statusBadge = '<span class="bg-yellow-100 text-yellow-800 px-3 py-1 rounded-full text-sm font-semibold"><i class="fas fa-clock mr-1"></i>Needs Grading</span>';
        statusColor = 'border-yellow-300';
    }

    return `
        <div class="glass-white rounded-xl shadow-lg p-6 border-2 ${statusColor}">
            <!-- Header -->
            <div class="flex items-start justify-between mb-4">
                <div class="flex-1">
                    <div class="flex items-center space-x-3 mb-2">
                        <span class="text-lg font-bold text-gray-700">Q${index + 1}.</span>
                        ${statusBadge}
                        <span class="bg-purple-100 text-purple-800 px-3 py-1 rounded-full text-sm font-semibold">
                            ${question.marks} marks
                        </span>
                    </div>
                    <h3 class="text-xl font-semibold text-gray-800">${question.questionText}</h3>
                </div>
            </div>

            <!-- Question Details (for MCQ/MSQ/TF) -->
            ${renderQuestionDetails(question)}

            <!-- Student Answer -->
            ${isAnswered ? `
                <div class="mb-4">
                    <h4 class="text-sm font-bold text-gray-700 mb-2">Student's Answer:</h4>
                    <div class="answer-box p-4 rounded-lg">
                        ${renderStudentAnswer(question, answer)}
                    </div>
                </div>
            ` : '<p class="text-gray-500 italic mb-4">Student did not answer this question.</p>'}

            <!-- Grading Section (for manual grading) -->
            ${needsManualGrading ? `
                <div class="bg-blue-50 border-2 border-blue-200 rounded-lg p-4 mt-4">
                    <h4 class="text-sm font-bold text-blue-800 mb-3">Manual Grading Required</h4>
                    
                    <div class="space-y-3">
                        <div>
                            <label class="block text-sm font-semibold text-gray-700 mb-2">
                                Marks Awarded (Max: ${question.marks})
                            </label>
                            <input type="number" id="marks-${question._id}" 
                                   min="0" max="${question.marks}" step="0.5"
                                   value="${answer.marksAwarded || 0}"
                                   onchange="updateGrade('${question._id}', '${question.marks}')"
                                   class="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-600">
                        </div>
                        
                        <div>
                            <label class="block text-sm font-semibold text-gray-700 mb-2">
                                Feedback (Optional)
                            </label>
                            <textarea id="feedback-${question._id}" rows="2"
                                      onchange="updateGrade('${question._id}', '${question.marks}')"
                                      class="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-600 resize-none"
                                      placeholder="Provide feedback to the student...">${answer.feedback || ''}</textarea>
                        </div>

                        <div class="flex space-x-2">
                            <button onclick="quickGrade('${question._id}', ${question.marks}, 'full')" 
                                    class="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-all">
                                Full Marks
                            </button>
                            <button onclick="quickGrade('${question._id}', ${question.marks}, 'half')" 
                                    class="flex-1 px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-all">
                                Half Marks
                            </button>
                            <button onclick="quickGrade('${question._id}', ${question.marks}, 'zero')" 
                                    class="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-all">
                                Zero
                            </button>
                        </div>
                    </div>
                </div>
            ` : ''}

            <!-- Current Score Display -->
            ${answer && answer.marksAwarded !== undefined ? `
                <div class="mt-4 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                    <div class="flex items-center justify-between">
                        <span class="font-semibold text-purple-800">Score:</span>
                        <span class="text-xl font-bold text-purple-600">${answer.marksAwarded} / ${question.marks}</span>
                    </div>
                </div>
            ` : ''}
        </div>
    `;
};

// Render Question Details
const renderQuestionDetails = (question) => {
    if (question.type === 'mcq' || question.type === 'msq') {
        return `
            <div class="mb-4 space-y-2">
                ${question.options.map((option, i) => {
                    const isCorrect = Array.isArray(question.correctAnswer)
                        ? question.correctAnswer.includes(i)
                        : question.correctAnswer === i;
                    return `
                        <div class="flex items-center space-x-2 p-2 rounded ${isCorrect ? 'bg-green-50' : ''}">
                            <span class="font-semibold text-gray-600">${String.fromCharCode(65 + i)}.</span>
                            <span class="${isCorrect ? 'text-green-800 font-semibold' : 'text-gray-700'}">${option}</span>
                            ${isCorrect ? '<i class="fas fa-check text-green-600 ml-auto"></i>' : ''}
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    } else if (question.type === 'tf') {
        const correctAnswer = question.correctAnswer === true || question.correctAnswer === 'true';
        return `
            <div class="mb-4">
                <p class="text-sm text-gray-600">Correct Answer: <span class="font-bold text-green-600">${correctAnswer ? 'True' : 'False'}</span></p>
            </div>
        `;
    }
    return '';
};

// Render Student Answer
const renderStudentAnswer = (question, answer) => {
    if (question.type === 'mcq' || question.type === 'msq') {
        const studentAnswer = answer.answer;
        if (Array.isArray(studentAnswer)) {
            return studentAnswer.map(i => `<strong>${String.fromCharCode(65 + i)}.</strong> ${question.options[i]}`).join('<br>');
        } else {
            return `<strong>${String.fromCharCode(65 + studentAnswer)}.</strong> ${question.options[studentAnswer]}`;
        }
    } else if (question.type === 'tf') {
        return `<strong>${answer.answer === true || answer.answer === 'true' ? 'True' : 'False'}</strong>`;
    } else if (question.type === 'code') {
        return `<pre class="code-display p-4 rounded-lg overflow-x-auto text-sm">${answer.answer || 'No code provided'}</pre>`;
    } else if (question.type === 'image') {
        return answer.answer 
            ? `<img src="${answer.answer}" class="max-w-full h-auto rounded-lg shadow-lg">`
            : 'No image uploaded';
    } else {
        return `<p class="text-gray-800 whitespace-pre-wrap">${answer.answer || 'No answer provided'}</p>`;
    }
};

// Update Grade
const updateGrade = (questionId, maxMarks) => {
    const marks = parseFloat(document.getElementById(`marks-${questionId}`).value) || 0;
    const feedback = document.getElementById(`feedback-${questionId}`).value;

    if (marks < 0 || marks > maxMarks) {
        showToast(`Marks must be between 0 and ${maxMarks}`, 'warning');
        return;
    }

    grades[questionId] = { marks, feedback };
    updateTotalScore();
    showToast('Grade updated', 'success');
};

// Quick Grade
const quickGrade = (questionId, maxMarks, type) => {
    let marks = 0;
    if (type === 'full') marks = maxMarks;
    else if (type === 'half') marks = maxMarks / 2;
    
    document.getElementById(`marks-${questionId}`).value = marks;
    grades[questionId] = { marks, feedback: grades[questionId]?.feedback || '' };
    updateTotalScore();
    showToast(`Awarded ${marks} marks`, 'success');
};

// Update Total Score
const updateTotalScore = () => {
    let totalAwarded = 0;

    // Add auto-graded marks
    attempt.answers?.forEach(answer => {
        if (answer.marksAwarded !== undefined) {
            totalAwarded += answer.marksAwarded;
        }
    });

    // Add manual grades
    Object.values(grades).forEach(grade => {
        totalAwarded += grade.marks;
    });

    const percentage = Math.round((totalAwarded / attempt.testId.totalMarks) * 100);
    const xp = Math.round(totalAwarded * 10); // 10 XP per mark

    document.getElementById('currentMarks').textContent = Math.round(totalAwarded);
    document.getElementById('scorePercentage').textContent = `${percentage}%`;
    document.getElementById('xpToAward').textContent = xp;
};

// Finalize Grading
const finalizeGrading = async () => {
    if (!confirm('Finalize grading and award XP? This will notify the student.')) return;

    try {
        // Prepare grades array
        const gradesArray = Object.entries(grades).map(([questionId, grade]) => ({
            questionId,
            marksAwarded: grade.marks,
            feedback: grade.feedback
        }));

        await apiCall(`/grading/attempts/${attemptId}/batch-grade`, 'POST', {
            grades: gradesArray
        });

        await apiCall(`/grading/attempts/${attemptId}/finalize`, 'POST');

        showToast('Grading completed and XP awarded!', 'success');
        
        setTimeout(() => {
            window.location.href = 'grading-dashboard.html';
        }, 1500);
    } catch (error) {
        console.error('Failed to finalize grading:', error);
    }
};

// Extend Time
const extendTime = async () => {
    const minutes = prompt('Enter additional minutes to grant:');
    if (!minutes || isNaN(minutes)) return;

    try {
        await apiCall(`/grading/attempts/${attemptId}/extend-time`, 'POST', {
            additionalMinutes: parseInt(minutes)
        });

        showToast(`Extended time by ${minutes} minutes`, 'success');
    } catch (error) {
        console.error('Failed to extend time:', error);
    }
};

// Reset Attempt
const resetAttempt = async () => {
    if (!confirm('Reset this attempt? Student will be able to retake the test. This cannot be undone.')) return;

    try {
        await apiCall(`/grading/attempts/${attemptId}/reset`, 'POST');
        showToast('Attempt reset successfully', 'success');
        
        setTimeout(() => {
            window.location.href = 'grading-dashboard.html';
        }, 1500);
    } catch (error) {
        console.error('Failed to reset attempt:', error);
    }
};

// View Full Cheat Report
const viewFullCheatReport = async () => {
    try {
        const response = await apiCall(`/anticheat/attempts/${attemptId}/report`);
        const report = response.report;
        
        const details = `
Anti-Cheat Report
================

Overall Cheat Score: ${report.cheatScore}%
${report.suspiciousActivity ? '⚠️ FLAGGED FOR REVIEW' : '✅ No major violations'}

Violations:
-----------
Tab Switches: ${report.tabSwitches}
Fullscreen Exits: ${report.fullscreenExits}
Webcam Captures: ${report.webcamCaptures?.length || 0}

Timestamps:
-----------
${report.violations?.map(v => `${v.type} at ${new Date(v.timestamp).toLocaleString()}`).join('\n') || 'None'}

Recommendation:
---------------
${report.cheatScore < 30 ? 'Strong evidence of cheating. Consider invalidating submission.' :
  report.cheatScore < 50 ? 'Moderate violations detected. Review carefully before awarding full credit.' :
  'Minor or no violations. Submission appears legitimate.'}
        `;
        
        alert(details);
    } catch (error) {
        console.error('Failed to load cheat report:', error);
    }
};
