
let attemptId = '';
let test = null;
let questions = [];
let currentQuestionIndex = 0;
let answers = {};
let timeRemaining = 0; // in seconds
let timerInterval = null;
let antiCheatSettings = null;
let webcamStream = null;
let tabSwitches = 0;
let fullscreenExits = 0;


    const options = { method, headers };
    if (body) options.body = JSON.stringify(body);

    try {
        const response = await fetch(`${API_URL}${endpoint}`, options);
        const data = await response.json();
        
        if (!response.ok) throw new Error(data.message || 'API request failed');
        return data;
    } catch (error) {
        console.error('API Error:', error);
        alert(error.message);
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
        window.location.href = 'student-tests.html';
        return;
    }

    await loadAttempt();
    await enterFullscreen();
    setupAntiCheat();
    startTimer();
});

// Load Attempt
const loadAttempt = async () => {
    try {
        const response = await apiCall(`/attempts/${attemptId}`);
        test = response.test;
        questions = response.questions || [];
        antiCheatSettings = test.antiCheat || {};

        // Load saved answers
        if (response.attempt.answers) {
            response.attempt.answers.forEach(ans => {
                if (ans.answer !== null && ans.answer !== undefined) {
                    answers[ans.questionId] = ans.answer;
                }
            });
        }

        // Use server-calculated time remaining (accounts for extensions)
        timeRemaining = response.attempt.timeRemaining || 0;

        document.getElementById('testTitle').textContent = test.testName;
        
        renderQuestionNav();
        displayQuestion(0);
    } catch (error) {
        console.error('Failed to load attempt:', error);
        window.location.href = 'student-tests.html';
    }
};

// Render Question Navigation
const renderQuestionNav = () => {
    const nav = document.getElementById('questionNav');
    nav.innerHTML = questions.map((q, index) => {
        const isAnswered = answers[q._id] !== undefined;
        const isCurrent = index === currentQuestionIndex;
        
        let classes = 'question-nav-btn w-10 h-10 rounded flex items-center justify-center font-semibold text-sm';
        if (isCurrent) classes += ' current';
        else if (isAnswered) classes += ' answered';
        else classes += ' bg-gray-200 text-gray-700';
        
        return `<button onclick="goToQuestion(${index})" class="${classes}">${index + 1}</button>`;
    }).join('');
};

// Display Question
const displayQuestion = (index) => {
    if (index < 0 || index >= questions.length) return;
    
    currentQuestionIndex = index;
    const question = questions[index];
    const container = document.getElementById('questionContainer');

    // Update progress
    document.getElementById('questionProgress').textContent = `Question ${index + 1} of ${questions.length}`;
    const progress = ((index + 1) / questions.length) * 100;
    document.getElementById('progressBar').style.width = `${progress}%`;

    // Update navigation buttons
    document.getElementById('prevBtn').disabled = index === 0;
    document.getElementById('nextBtn').textContent = index === questions.length - 1 ? 'Submit Test' : 'Next';
    document.getElementById('nextBtn').innerHTML = index === questions.length - 1 ? 
        '<i class="fas fa-check mr-2"></i>Submit Test' : 
        'Next<i class="fas fa-arrow-right ml-2"></i>';

    // Render question based on type
    container.innerHTML = renderQuestion(question);
    
    // Restore saved answer
    if (answers[question._id] !== undefined) {
        restoreAnswer(question);
    }

    renderQuestionNav();
};

// Render Question Content
const renderQuestion = (question) => {
    let html = `
        <div class="mb-6">
            <div class="flex items-start justify-between mb-4">
                <h2 class="text-2xl font-bold text-gray-800 flex-1">${question.questionText}</h2>
                <span class="bg-purple-100 text-purple-800 px-4 py-2 rounded-lg font-bold text-lg ml-4">
                    ${question.marks} marks
                </span>
            </div>
            ${question.explanation ? `<p class="text-gray-600 text-sm mb-4">${question.explanation}</p>` : ''}
        </div>
    `;

    if (question.type === 'mcq') {
        html += renderMCQ(question);
    } else if (question.type === 'msq') {
        html += renderMSQ(question);
    } else if (question.type === 'tf') {
        html += renderTrueFalse(question);
    } else if (question.type === 'blanks') {
        html += renderBlanks(question);
    } else if (question.type === 'short' || question.type === 'long') {
        html += renderTextAnswer(question);
    } else if (question.type === 'code') {
        html += renderCode(question);
    } else if (question.type === 'image') {
        html += renderImageUpload(question);
    }

    return html;
};

// Render MCQ
const renderMCQ = (question) => {
    return `
        <div class="space-y-3" id="options-${question._id}">
            ${question.options.map((option, index) => `
                <div class="option-card border-2 border-gray-300 rounded-lg p-4" 
                     onclick="selectMCQ('${question._id}', ${index})"
                     data-option-index="${index}">
                    <div class="flex items-center space-x-3">
                        <div class="w-6 h-6 rounded-full border-2 border-gray-400 flex items-center justify-center">
                            <div class="w-3 h-3 rounded-full bg-transparent option-dot"></div>
                        </div>
                        <span class="font-semibold text-gray-700">${String.fromCharCode(65 + index)}.</span>
                        <span class="flex-1 text-gray-800">${option}</span>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
};

// Render MSQ
const renderMSQ = (question) => {
    return `
        <div class="space-y-3" id="options-${question._id}">
            ${question.options.map((option, index) => `
                <div class="option-card border-2 border-gray-300 rounded-lg p-4" 
                     onclick="toggleMSQ('${question._id}', ${index})"
                     data-option-index="${index}">
                    <div class="flex items-center space-x-3">
                        <div class="w-6 h-6 rounded border-2 border-gray-400 flex items-center justify-center option-checkbox">
                            <i class="fas fa-check text-white text-sm hidden"></i>
                        </div>
                        <span class="font-semibold text-gray-700">${String.fromCharCode(65 + index)}.</span>
                        <span class="flex-1 text-gray-800">${option}</span>
                    </div>
                </div>
            `).join('')}
        </div>
        <p class="text-sm text-gray-500 mt-4"><i class="fas fa-info-circle mr-1"></i>Select all that apply</p>
    `;
};

// Render True/False
const renderTrueFalse = (question) => {
    return `
        <div class="grid grid-cols-2 gap-6" id="options-${question._id}">
            <div class="option-card border-2 border-gray-300 rounded-lg p-8 text-center" 
                 onclick="selectTF('${question._id}', true)"
                 data-value="true">
                <i class="fas fa-check-circle text-6xl text-green-600 mb-4"></i>
                <h3 class="text-2xl font-bold text-gray-800">True</h3>
            </div>
            <div class="option-card border-2 border-gray-300 rounded-lg p-8 text-center" 
                 onclick="selectTF('${question._id}', false)"
                 data-value="false">
                <i class="fas fa-times-circle text-6xl text-red-600 mb-4"></i>
                <h3 class="text-2xl font-bold text-gray-800">False</h3>
            </div>
        </div>
    `;
};

// Render Blanks
const renderBlanks = (question) => {
    return `
        <div class="mb-4">
            <label class="block text-sm font-semibold text-gray-700 mb-2">Your Answer:</label>
            <input type="text" id="answer-${question._id}" 
                   class="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-600 focus:border-transparent text-lg"
                   placeholder="Type your answer here..."
                   onchange="saveTextAnswer('${question._id}')">
        </div>
    `;
};

// Render Text Answer
const renderTextAnswer = (question) => {
    const rows = question.type === 'long' ? 10 : 4;
    return `
        <div class="mb-4">
            <label class="block text-sm font-semibold text-gray-700 mb-2">Your Answer:</label>
            <textarea id="answer-${question._id}" rows="${rows}"
                      class="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-600 focus:border-transparent resize-none"
                      placeholder="Type your answer here..."
                      maxlength="${question.maxLength || 2000}"
                      onchange="saveTextAnswer('${question._id}')"></textarea>
            <p class="text-sm text-gray-500 mt-2">
                <span id="charCount-${question._id}">0</span> / ${question.maxLength || 2000} characters
            </p>
        </div>
    `;
};

// Render Code
const renderCode = (question) => {
    return `
        <div class="mb-4">
            <label class="block text-sm font-semibold text-gray-700 mb-2">
                Write your code (${question.codingDetails?.language || 'Any Language'}):
            </label>
            <textarea id="answer-${question._id}" rows="12"
                      class="w-full px-4 py-3 border-2 border-gray-300 rounded-lg font-mono text-sm code-editor resize-none"
                      placeholder="// Write your code here..."
                      onchange="saveTextAnswer('${question._id}')"></textarea>
        </div>
    `;
};

// Render Image Upload
const renderImageUpload = (question) => {
    return `
        <div class="mb-4">
            <label class="block text-sm font-semibold text-gray-700 mb-2">Upload Image:</label>
            <input type="file" id="answer-${question._id}" accept="image/*"
                   class="w-full px-4 py-3 border-2 border-gray-300 rounded-lg"
                   onchange="handleImageUpload('${question._id}', event)">
            <p class="text-sm text-gray-500 mt-2">Max file size: ${question.maxFileSize || 5}MB</p>
            <div id="preview-${question._id}" class="mt-4"></div>
        </div>
    `;
};

// Select MCQ
const selectMCQ = (questionId, optionIndex) => {
    const container = document.getElementById(`options-${questionId}`);
    container.querySelectorAll('.option-card').forEach(card => {
        card.classList.remove('selected');
        card.querySelector('.option-dot').style.background = 'transparent';
    });
    
    const selected = container.querySelector(`[data-option-index="${optionIndex}"]`);
    selected.classList.add('selected');
    selected.querySelector('.option-dot').style.background = 'white';
    
    answers[questionId] = optionIndex;
    saveAnswer(questionId, optionIndex);
};

// Toggle MSQ
const toggleMSQ = (questionId, optionIndex) => {
    if (!answers[questionId]) answers[questionId] = [];
    
    const index = answers[questionId].indexOf(optionIndex);
    if (index > -1) {
        answers[questionId].splice(index, 1);
    } else {
        answers[questionId].push(optionIndex);
    }
    
    const container = document.getElementById(`options-${questionId}`);
    const card = container.querySelector(`[data-option-index="${optionIndex}"]`);
    const checkbox = card.querySelector('.option-checkbox');
    const icon = checkbox.querySelector('i');
    
    if (index > -1) {
        card.classList.remove('selected');
        checkbox.style.background = 'transparent';
        icon.classList.add('hidden');
    } else {
        card.classList.add('selected');
        checkbox.style.background = '#667eea';
        icon.classList.remove('hidden');
    }
    
    saveAnswer(questionId, answers[questionId]);
};

// Select True/False
const selectTF = (questionId, value) => {
    const container = document.getElementById(`options-${questionId}`);
    container.querySelectorAll('.option-card').forEach(card => {
        card.classList.remove('selected');
    });
    
    const selected = container.querySelector(`[data-value="${value}"]`);
    selected.classList.add('selected');
    
    answers[questionId] = value;
    saveAnswer(questionId, value);
};

// Save Text Answer
const saveTextAnswer = (questionId) => {
    const input = document.getElementById(`answer-${questionId}`);
    answers[questionId] = input.value;
    saveAnswer(questionId, input.value);
    
    // Update character count
    const charCount = document.getElementById(`charCount-${questionId}`);
    if (charCount) {
        charCount.textContent = input.value.length;
    }
};

// Handle Image Upload
const handleImageUpload = (questionId, event) => {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const preview = document.getElementById(`preview-${questionId}`);
            preview.innerHTML = `<img src="${e.target.result}" class="max-w-full h-auto rounded-lg shadow-lg">`;
            answers[questionId] = e.target.result; // Base64
            saveAnswer(questionId, e.target.result);
        };
        reader.readAsDataURL(file);
    }
};

// Restore Answer
const restoreAnswer = (question) => {
    const answer = answers[question._id];
    if (answer === undefined) return;

    if (question.type === 'mcq') {
        selectMCQ(question._id, answer);
    } else if (question.type === 'msq') {
        answer.forEach(index => toggleMSQ(question._id, index));
    } else if (question.type === 'tf') {
        selectTF(question._id, answer);
    } else if (question.type === 'blanks' || question.type === 'short' || question.type === 'long' || question.type === 'code') {
        const input = document.getElementById(`answer-${question._id}`);
        if (input) input.value = answer;
    }
};

// Save Answer to Server
const saveAnswer = async (questionId, answer) => {
    try {
        await apiCall(`/attempts/${attemptId}/answer`, 'POST', {
            questionId,
            answer
        });
        renderQuestionNav();
    } catch (error) {
        console.error('Failed to save answer:', error);
    }
};

// Clear Answer
const clearAnswer = () => {
    const question = questions[currentQuestionIndex];
    delete answers[question._id];
    displayQuestion(currentQuestionIndex);
    saveAnswer(question._id, null);
};

// Navigation
const goToQuestion = (index) => {
    displayQuestion(index);
};

const previousQuestion = () => {
    if (currentQuestionIndex > 0) {
        displayQuestion(currentQuestionIndex - 1);
    }
};

const nextQuestion = () => {
    if (currentQuestionIndex < questions.length - 1) {
        displayQuestion(currentQuestionIndex + 1);
    } else {
        confirmSubmit();
    }
};

// Timer
const startTimer = () => {
    updateTimerDisplay();
    
    timerInterval = setInterval(() => {
        timeRemaining--;
        updateTimerDisplay();
        
        if (timeRemaining <= 0) {
            clearInterval(timerInterval);
            autoSubmit();
        } else if (timeRemaining <= 300) { // 5 minutes warning
            document.getElementById('timerDisplay').classList.add('bg-red-50');
            document.getElementById('timerDisplay').classList.remove('bg-green-50');
            document.getElementById('timerText').classList.add('text-red-600', 'timer-warning');
            document.getElementById('timerText').classList.remove('text-green-600');
        }
    }, 1000);
};

const updateTimerDisplay = () => {
    const minutes = Math.floor(timeRemaining / 60);
    const seconds = timeRemaining % 60;
    document.getElementById('timerText').textContent = 
        `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
};

// Submit
const confirmSubmit = () => {
    const answeredCount = Object.keys(answers).length;
    const unansweredCount = questions.length - answeredCount;
    
    document.getElementById('answeredCount').textContent = answeredCount;
    document.getElementById('unansweredCount').textContent = unansweredCount;
    document.getElementById('remainingTime').textContent = document.getElementById('timerText').textContent;
    
    document.getElementById('submitModal').classList.remove('hidden');
};

const hideSubmitModal = () => {
    document.getElementById('submitModal').classList.add('hidden');
};

const submitTest = async () => {
    clearInterval(timerInterval);
    
    try {
        await apiCall(`/attempts/${attemptId}/submit`, 'POST');
        window.location.href = `test-results.html?attemptId=${attemptId}`;
    } catch (error) {
        console.error('Failed to submit test:', error);
    }
};

const autoSubmit = () => {
    alert('Time is up! Submitting test automatically.');
    submitTest();
};

// Fullscreen
const enterFullscreen = async () => {
    try {
        await document.documentElement.requestFullscreen();
    } catch (error) {
        console.error('Fullscreen failed:', error);
    }
};

// Anti-Cheat
const setupAntiCheat = () => {
    if (!antiCheatSettings || (!antiCheatSettings.tabSwitch && !antiCheatSettings.fullscreenLock && !antiCheatSettings.webcamProctoring?.enabled)) return;

    // Tab visibility tracking
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            tabSwitches++;
            logAntiCheat('tab_switch');
        }
    });

    // Fullscreen exit tracking
    document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement) {
            fullscreenExits++;
            logAntiCheat('fullscreen_exit');
            enterFullscreen(); // Re-enter
        }
    });

    // Initialize webcam
    initWebcam();
};

const initWebcam = async () => {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        webcamStream = stream;
        document.getElementById('webcam').srcObject = stream;
        
        // Capture frame every 30 seconds
        setInterval(captureWebcam, 30000);
    } catch (error) {
        console.error('Webcam access failed:', error);
    }
};

const captureWebcam = async () => {
    const video = document.getElementById('webcam');
    const canvas = document.getElementById('webcamCanvas');
    const context = canvas.getContext('2d');
    
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0);
    
    const photoData = canvas.toDataURL('image/jpeg', 0.7);
    
    try {
        await apiCall(`/attempts/${attemptId}/webcam-photo`, 'POST', { photoData });
        console.log('Webcam photo captured and uploaded');
    } catch (error) {
        console.error('Failed to upload webcam:', error);
    }
};

const logAntiCheat = async (type) => {
    try {
        await apiCall(`/attempts/${attemptId}/log-${type.replace('_', '-')}`, 'POST');
    } catch (error) {
        console.error('Failed to log anti-cheat:', error);
    }
};

// Prevent page close
window.addEventListener('beforeunload', (e) => {
    if (timeRemaining > 0) {
        e.preventDefault();
        e.returnValue = '';
    }
});
