
let testId = '';
let questions = [];
let currentEditingQuestionId = null;

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    if (!getAuthToken()) {
        window.location.href = '../login/role-select.html';
        return;
    }

    // Get testId from URL
    const params = new URLSearchParams(window.location.search);
    testId = params.get('testId');

    if (!testId) {
        showToast('No test ID provided', 'error');
        window.location.href = 'teacher-dashboard.html';
        return;
    }

    await loadTestDetails();
    await loadQuestions();
});

// Load Test Details
const loadTestDetails = async () => {
    try {
        const response = await apiCall(`/tests/${testId}`);
        document.getElementById('testTitle').textContent = response.test.testName;
        document.getElementById('testId').textContent = response.test.testId;
    } catch (error) {
        console.error('Failed to load test:', error);
    }
};

// Load Questions
const loadQuestions = async () => {
    try {
        const response = await apiCall(`/questions/tests/${testId}/questions`);
        questions = [...(response.regular || []), ...(response.ghost || [])];
        updateQuestionCount();
        displayQuestions();
    } catch (error) {
        console.error('Failed to load questions:', error);
    }
};

// Update Question Count & Progress
const updateQuestionCount = () => {
    document.getElementById('questionCount').textContent = questions.length;
    const progress = Math.min((questions.length / 10) * 100, 100); // Assuming target of 10 questions
    document.getElementById('progressBar').style.width = `${progress}%`;
};

// Display Questions
const displayQuestions = () => {
    const container = document.getElementById('questionsContainer');
    const emptyState = document.getElementById('emptyState');

    if (questions.length === 0) {
        if (emptyState) {
            emptyState.classList.remove('hidden');
        }
        // Remove any existing questions list
        const existingList = document.getElementById('questionsList');
        if (existingList) {
            existingList.remove();
        }
        return;
    }

    // Hide empty state
    if (emptyState) {
        emptyState.classList.add('hidden');
    }
    
    // Create or get questions list container
    let questionsList = document.getElementById('questionsList');
    if (!questionsList) {
        questionsList = document.createElement('div');
        questionsList.id = 'questionsList';
        container.appendChild(questionsList);
    }
    
    // Update questions list
    questionsList.innerHTML = questions.map((q, index) => createQuestionCard(q, index)).join('');
    initializeDragAndDrop();
};

// Create Question Card
const createQuestionCard = (question, index) => {
    const typeIcons = {
        mcq: 'list-ul',
        msq: 'check-double',
        tf: 'check-circle',
        blanks: 'underline',
        short: 'align-left',
        long: 'align-justify',
        code: 'code',
        image: 'image'
    };

    const typeBadgeClasses = {
        mcq: 'bg-purple-100 text-purple-800',
        msq: 'bg-blue-100 text-blue-800',
        tf: 'bg-green-100 text-green-800',
        blanks: 'bg-yellow-100 text-yellow-800',
        short: 'bg-indigo-100 text-indigo-800',
        long: 'bg-pink-100 text-pink-800',
        code: 'bg-gray-100 text-gray-800',
        image: 'bg-red-100 text-red-800'
    };

    const badgeClass = typeBadgeClasses[question.type] || 'bg-gray-100 text-gray-800';

    return `
        <div class="question-card glass-white rounded-xl p-6 mb-4" 
             draggable="true" 
             data-question-id="${question._id}"
             data-index="${index}">
            <!-- Header -->
            <div class="flex items-start justify-between mb-4">
                <div class="flex items-center space-x-3 flex-1">
                    <div class="${badgeClass} px-3 py-1 rounded-full text-xs font-semibold flex items-center space-x-1">
                        <i class="fas fa-${typeIcons[question.type]}"></i>
                        <span>${question.type.toUpperCase()}</span>
                    </div>
                    <span class="text-gray-500 font-semibold">Q${index + 1}</span>
                    <span class="text-sm text-gray-600">${question.marks} marks</span>
                    ${question.aiGenerated ? '<span class="bg-purple-100 text-purple-800 px-2 py-1 rounded text-xs"><i class="fas fa-robot mr-1"></i>AI</span>' : ''}
                </div>
                <div class="flex items-center space-x-2">
                    <button onclick="editQuestion('${question._id}')" 
                            class="p-2 rounded-lg hover:bg-gray-100 transition-all"
                            title="Edit">
                        <i class="fas fa-edit text-gray-600"></i>
                    </button>
                    <button onclick="duplicateQuestion('${question._id}')" 
                            class="p-2 rounded-lg hover:bg-gray-100 transition-all"
                            title="Duplicate">
                        <i class="fas fa-copy text-gray-600"></i>
                    </button>
                    <button onclick="deleteQuestion('${question._id}')" 
                            class="p-2 rounded-lg hover:bg-gray-100 transition-all"
                            title="Delete">
                        <i class="fas fa-trash text-red-600"></i>
                    </button>
                    <div class="cursor-move p-2">
                        <i class="fas fa-grip-vertical text-gray-400"></i>
                    </div>
                </div>
            </div>

            <!-- Question Text -->
            <div class="mb-4">
                <p class="text-gray-800 font-medium leading-relaxed">${question.questionText}</p>
            </div>

            <!-- Options (for MCQ/MSQ/TF) -->
            ${question.options && question.options.length > 0 ? `
                <div class="space-y-2">
                    ${question.options.map((opt, i) => {
                        const isCorrect = Array.isArray(question.correctAnswer) 
                            ? question.correctAnswer.includes(i) 
                            : question.correctAnswer === i;
                        return `
                            <div class="flex items-center space-x-2 p-3 rounded-lg ${isCorrect ? 'bg-green-50 border border-green-200' : 'bg-gray-50'}">
                                <span class="font-semibold text-gray-600">${String.fromCharCode(65 + i)}.</span>
                                <span class="flex-1 ${isCorrect ? 'text-green-800 font-semibold' : 'text-gray-700'}">${opt}</span>
                                ${isCorrect ? '<i class="fas fa-check text-green-600"></i>' : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
            ` : ''}

            <!-- Explanation -->
            ${question.explanation ? `
                <div class="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                    <p class="text-sm text-blue-800"><i class="fas fa-info-circle mr-2"></i>${question.explanation}</p>
                </div>
            ` : ''}
        </div>
    `;
};

// AI Generation - Show Modal
const showAIModal = () => {
    document.getElementById('aiModal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    switchAITab('text'); // ensure active tab is highlighted
};

const hideAIModal = () => {
    document.getElementById('aiModal').classList.add('hidden');
    document.body.style.overflow = 'auto';
};

// Switch AI Tab
const switchAITab = (tab) => {
    document.querySelectorAll('.ai-tab').forEach(t => {
        t.classList.remove('active', 'bg-purple-600', 'text-white');
        t.classList.add('bg-gray-100', 'text-gray-700');
    });
    
    document.querySelector(`[data-tab="${tab}"]`).classList.add('active', 'bg-purple-600', 'text-white');
    document.querySelector(`[data-tab="${tab}"]`).classList.remove('bg-gray-100', 'text-gray-700');

    document.querySelectorAll('.ai-tab-content').forEach(content => {
        content.classList.add('hidden');
    });
    
    document.getElementById(`ai${tab.charAt(0).toUpperCase() + tab.slice(1)}Tab`).classList.remove('hidden');
};

// AI Form - From Text
document.getElementById('aiTextForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const content = document.getElementById('aiContent').value;
    const count = parseInt(document.getElementById('aiCountText').value);
    const difficulty = document.getElementById('aiDifficultyText').value;
    
    const checkedTypes = Array.from(document.querySelectorAll('.ai-type-checkbox:checked'))
        .map(cb => cb.value);

    if (checkedTypes.length === 0) {
        showToast('Please select at least one question type', 'warning');
        return;
    }

    if (content.length < 50) {
        showToast('Content must be at least 50 characters', 'warning');
        return;
    }

    showAILoading();

    try {
        const response = await apiCall('/ai/generate-from-text', 'POST', {
            testId,
            content,
            count,
            questionTypes: checkedTypes,
            difficulty,
            language: 'en'
        });

        showToast(`Successfully generated ${response.questions.length} questions!`);
        hideAIModal();
        await loadQuestions();
    } catch (error) {
        console.error('AI generation failed:', error);
    } finally {
        hideAILoading();
    }
});

// AI Form - From Topic
document.getElementById('aiTopicForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const topic = document.getElementById('aiTopic').value;
    const keywords = document.getElementById('aiKeywords').value
        .split(',')
        .map(k => k.trim())
        .filter(k => k.length > 0);
    const count = parseInt(document.getElementById('aiCountTopic').value);
    const difficulty = document.getElementById('aiDifficultyTopic').value;

    showAILoading();

    try {
        const response = await apiCall('/ai/generate-from-topic', 'POST', {
            testId,
            topic,
            keywords,
            count,
            questionTypes: ['mcq', 'msq', 'tf', 'short'],
            difficulty,
            language: 'en'
        });

        showToast(`Successfully generated ${response.questions.length} questions!`);
        hideAIModal();
        await loadQuestions();
    } catch (error) {
        console.error('AI generation failed:', error);
    } finally {
        hideAILoading();
    }
});

// AI Form - Ghost Questions
document.getElementById('aiGhostForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const count = parseInt(document.getElementById('aiGhostCount').value);
    const ghostPercentage = parseInt(document.getElementById('aiGhostPercentage').value);
    showAILoading();
    try {
        const response = await apiCall('/ai/generate-ghost-questions', 'POST', {
            testId,
            basedOnExistingQuestions: true,
            count,
            ghostPercentage
        });
        showToast(`Generated ${response.questions.length} ghost/trap questions!`, 'success');
        hideAIModal();
        await loadQuestions();
    } catch (error) {
        console.error('Ghost generation failed:', error);
    } finally {
        hideAILoading();
    }
});

const showAILoading = () => {
    document.querySelectorAll('.ai-tab-content').forEach(tab => tab.classList.add('hidden'));
    document.getElementById('aiLoading').classList.remove('hidden');
};

const hideAILoading = () => {
    document.getElementById('aiLoading').classList.add('hidden');
    switchAITab('text');
};

// Quick Add Question
const quickAddQuestion = (type) => {
    currentEditingQuestionId = null;
    showQuestionModal(type);
};

// Show Question Modal
const showQuestionModal = (type, question = null) => {
    const modal = document.getElementById('questionModal');
    const form = document.getElementById('questionForm');
    
    // Reset form
    form.reset();
    
    // Set modal title and icon
    const modalData = {
        mcq: { title: 'Multiple Choice Question', icon: 'list-ul', color: 'purple' },
        msq: { title: 'Multiple Select Question', icon: 'check-double', color: 'blue' },
        tf: { title: 'True/False Question', icon: 'check-circle', color: 'green' },
        blanks: { title: 'Fill in the Blanks', icon: 'underline', color: 'yellow' },
        short: { title: 'Short Answer', icon: 'align-left', color: 'indigo' },
        long: { title: 'Long Answer / Essay', icon: 'align-justify', color: 'pink' },
        code: { title: 'Code Question', icon: 'code', color: 'gray' },
        image: { title: 'Image Upload Question', icon: 'image', color: 'red' }
    };

    const data = modalData[type];
    document.getElementById('modalTypeText').textContent = data.title;
    document.getElementById('modalIcon').className = `fas fa-${data.icon} mr-3`;
    document.getElementById('submitButtonText').textContent = question ? 'Update Question' : 'Add Question';
    
    // Hide all type-specific sections
    document.getElementById('optionsSection').classList.add('hidden');
    document.getElementById('trueFalseSection').classList.add('hidden');
    document.getElementById('blanksSection').classList.add('hidden');
    document.getElementById('textAnswerSection').classList.add('hidden');
    document.getElementById('codeSection').classList.add('hidden');
    document.getElementById('imageSection').classList.add('hidden');
    
    // Show relevant sections
    if (type === 'mcq' || type === 'msq') {
        document.getElementById('optionsSection').classList.remove('hidden');
        initializeOptions(type, question);
    } else if (type === 'tf') {
        document.getElementById('trueFalseSection').classList.remove('hidden');
    } else if (type === 'blanks') {
        document.getElementById('blanksSection').classList.remove('hidden');
        // Initialize with one blank if editing new question
        if (!question) {
            const blanksContainer = document.getElementById('blanksAnswersContainer');
            blanksContainer.innerHTML = '';
            addBlankInput();
        }
    } else if (type === 'short' || type === 'long') {
        document.getElementById('textAnswerSection').classList.remove('hidden');
        if (type === 'long') {
            document.getElementById('maxLength').value = 2000;
        }
    } else if (type === 'code') {
        document.getElementById('codeSection').classList.remove('hidden');
    } else if (type === 'image') {
        document.getElementById('imageSection').classList.remove('hidden');
    }
    
    // If editing, populate form
    if (question) {
        document.getElementById('questionText').value = question.questionText;
        document.getElementById('questionMarks').value = question.marks;
        document.getElementById('questionDifficulty').value = question.difficulty || 'medium';
        document.getElementById('questionExplanation').value = question.explanation || '';
        
        if (type === 'tf') {
            const tfAnswer = question.correctAnswer === 'true' || question.correctAnswer === true;
            document.querySelector(`input[name="tfAnswer"][value="${tfAnswer}"]`).checked = true;
        } else if (type === 'blanks') {
            // Clear existing blanks
            const blanksContainer = document.getElementById('blanksAnswersContainer');
            blanksContainer.innerHTML = '';
            
            // Load existing blanks
            if (question.blanksAnswers && question.blanksAnswers.length > 0) {
                question.blanksAnswers.forEach((blank, index) => {
                    addBlankInput(blank.acceptedAnswers?.join(', ') || '');
                });
            } else {
                // Add at least one blank input
                addBlankInput();
            }
            document.getElementById('blanksCaseSensitive').checked = question.caseSensitive || false;
        } else if (type === 'short' || type === 'long') {
            document.getElementById('sampleAnswer').value = question.sampleAnswer || '';
            document.getElementById('maxLength').value = question.maxLength || (type === 'long' ? 2000 : 500);
        } else if (type === 'code') {
            document.getElementById('codeLanguage').value = question.codingDetails?.language || 'javascript';
            document.getElementById('codeSolution').value = question.codingDetails?.starterCode || '';
        } else if (type === 'image') {
            document.getElementById('imageAnswer').value = question.expectedAnswer || '';
            document.getElementById('imageMaxSize').value = question.maxFileSize || 5;
        }
    }
    
    // Store question type
    form.dataset.questionType = type;
    
    // Show modal
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
};

const hideQuestionModal = () => {
    document.getElementById('questionModal').classList.add('hidden');
    document.body.style.overflow = 'auto';
    currentEditingQuestionId = null;
};

// Initialize Options (MCQ/MSQ)
const initializeOptions = (type, question = null) => {
    const container = document.getElementById('optionsList');
    container.innerHTML = '';
    
    const optionCount = question?.options?.length || 4;
    
    for (let i = 0; i < optionCount; i++) {
        const optionValue = question?.options?.[i] || '';
        const isCorrect = question ? 
            (Array.isArray(question.correctAnswer) ? question.correctAnswer.includes(i) : question.correctAnswer === i) 
            : false;
        addOptionElement(container, i, optionValue, isCorrect, type);
    }
};

const addOption = () => {
    const container = document.getElementById('optionsList');
    const index = container.children.length;
    const type = document.getElementById('questionForm').dataset.questionType;
    addOptionElement(container, index, '', false, type);
};

const addOptionElement = (container, index, value = '', isCorrect = false, type = 'mcq') => {
    const optionDiv = document.createElement('div');
    optionDiv.className = 'flex items-center space-x-3 p-3 bg-gray-50 rounded-lg';
    optionDiv.innerHTML = `
        <span class="font-semibold text-gray-700">${String.fromCharCode(65 + index)}.</span>
        <input type="text" placeholder="Enter option ${index + 1}" value="${value}" required
            class="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-600 option-input">
        <label class="flex items-center cursor-pointer">
            ${type === 'mcq' ? 
                `<input type="radio" name="correctOption" value="${index}" ${isCorrect ? 'checked' : ''} 
                    class="w-5 h-5 text-green-600">` :
                `<input type="checkbox" data-option-index="${index}" ${isCorrect ? 'checked' : ''} 
                    class="w-5 h-5 text-green-600 correct-checkbox">`
            }
            <span class="ml-2 text-sm text-gray-700">Correct</span>
        </label>
        ${index >= 2 ? `
            <button type="button" onclick="this.parentElement.remove()" 
                class="text-red-600 hover:text-red-700">
                <i class="fas fa-trash"></i>
            </button>
        ` : '<div class="w-6"></div>'}
    `;
    container.appendChild(optionDiv);
};

// Handle Question Form Submit
const handleQuestionSubmit = async (e) => {
    e.preventDefault();
    
    const type = e.target.dataset.questionType;
    const questionData = {
        type,
        questionText: document.getElementById('questionText').value,
        marks: parseInt(document.getElementById('questionMarks').value),
        difficulty: document.getElementById('questionDifficulty').value,
        explanation: document.getElementById('questionExplanation').value || undefined
    };

    // Type-specific data
    if (type === 'mcq' || type === 'msq') {
        const options = Array.from(document.querySelectorAll('.option-input')).map(input => input.value);
        questionData.options = options;
        
        if (type === 'mcq') {
            const selectedRadio = document.querySelector('input[name="correctOption"]:checked');
            if (!selectedRadio) {
                showToast('Please select a correct answer', 'warning');
                return;
            }
            questionData.correctAnswer = parseInt(selectedRadio.value);
        } else {
            const checkedBoxes = Array.from(document.querySelectorAll('.correct-checkbox:checked'));
            if (checkedBoxes.length === 0) {
                showToast('Please select at least one correct answer', 'warning');
                return;
            }
            questionData.correctAnswer = checkedBoxes.map(cb => parseInt(cb.dataset.optionIndex));
        }
    } else if (type === 'tf') {
        const selectedAnswer = document.querySelector('input[name="tfAnswer"]:checked');
        if (!selectedAnswer) {
            showToast('Please select True or False', 'warning');
            return;
        }
        questionData.correctAnswer = selectedAnswer.value === 'true';
    } else if (type === 'blanks') {
        // Get all blank answer inputs
        const blankInputs = document.querySelectorAll('.blank-answer-input');
        if (blankInputs.length === 0) {
            showToast('Please add at least one blank answer', 'warning');
            return;
        }
        
        const blanksAnswers = [];
        for (const input of blankInputs) {
            const answers = input.value.split(',').map(a => a.trim()).filter(a => a.length > 0);
            if (answers.length === 0) {
                showToast('All blanks must have at least one acceptable answer', 'warning');
                return;
            }
            blanksAnswers.push({
                blankIndex: blanksAnswers.length,
                acceptedAnswers: answers,
                caseSensitive: document.getElementById('blanksCaseSensitive').checked
            });
        }
        questionData.blanksAnswers = blanksAnswers;
        questionData.caseSensitive = document.getElementById('blanksCaseSensitive').checked;
    } else if (type === 'short' || type === 'long') {
        questionData.sampleAnswer = document.getElementById('sampleAnswer').value || undefined;
        questionData.maxLength = parseInt(document.getElementById('maxLength').value);
    } else if (type === 'code') {
        questionData.codingDetails = {
            language: document.getElementById('codeLanguage').value,
            starterCode: document.getElementById('codeSolution').value || undefined
        };
    } else if (type === 'image') {
        const expectedAnswer = document.getElementById('imageAnswer').value;
        if (!expectedAnswer.trim()) {
            showToast('Please describe the expected image content', 'warning');
            return;
        }
        questionData.expectedAnswer = expectedAnswer;
        questionData.maxFileSize = parseInt(document.getElementById('imageMaxSize').value);
    }

    try {
        if (currentEditingQuestionId) {
            await apiCall(`/questions/${currentEditingQuestionId}`, 'PATCH', questionData);
            showToast('Question updated successfully!');
        } else {
            await apiCall(`/questions/tests/${testId}/questions`, 'POST', questionData);
            showToast('Question added successfully!');
        }
        
        hideQuestionModal();
        await loadQuestions();
    } catch (error) {
        console.error('Failed to save question:', error);
    }
};

// Delete Question
const deleteQuestion = async (questionId) => {
    if (!confirm('Are you sure you want to delete this question?')) return;

    try {
        await apiCall(`/questions/${questionId}`, 'DELETE');
        showToast('Question deleted successfully!');
        await loadQuestions();
    } catch (error) {
        console.error('Failed to delete question:', error);
        showToast(`Failed to delete: ${error.message}`, 'error');
    }
};

// Duplicate Question
const duplicateQuestion = async (questionId) => {
    try {
        await apiCall(`/questions/${questionId}/duplicate`, 'POST');
        showToast('Question duplicated successfully!');
        await loadQuestions();
    } catch (error) {
        console.error('Failed to duplicate question:', error);
        showToast(`Failed to duplicate: ${error.message}`, 'error');
    }
};

// Edit Question
const editQuestion = (questionId) => {
    const question = questions.find(q => q._id === questionId);
    if (!question) {
        showToast('Question not found', 'error');
        return;
    }
    
    currentEditingQuestionId = questionId;
    showQuestionModal(question.type, question);
};

// Drag & Drop
let draggedElement = null;

const initializeDragAndDrop = () => {
    const cards = document.querySelectorAll('.question-card');

    cards.forEach(card => {
        card.addEventListener('dragstart', handleDragStart);
        card.addEventListener('dragend', handleDragEnd);
        card.addEventListener('dragover', handleDragOver);
        card.addEventListener('drop', handleDrop);
    });
};

const handleDragStart = (e) => {
    draggedElement = e.currentTarget;
    e.currentTarget.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/html', e.currentTarget.innerHTML);
};

const handleDragEnd = (e) => {
    e.currentTarget.classList.remove('dragging');
};

const handleDragOver = (e) => {
    if (e.preventDefault) e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    return false;
};

const handleDrop = async (e) => {
    if (e.stopPropagation) e.stopPropagation();
    
    const dropTarget = e.currentTarget;
    if (draggedElement !== dropTarget) {
        const draggedIndex = parseInt(draggedElement.dataset.index);
        const dropIndex = parseInt(dropTarget.dataset.index);

        // Reorder questions array
        const [movedQuestion] = questions.splice(draggedIndex, 1);
        questions.splice(dropIndex, 0, movedQuestion);

        // Update backend
        try {
            const questionOrder = questions.map(q => q._id);
            await apiCall(`/questions/tests/${testId}/questions/reorder`, 'POST', { questionOrder });
            showToast('Questions reordered successfully!');
            await loadQuestions();
        } catch (error) {
            console.error('Failed to reorder questions:', error);
            await loadQuestions(); // Reload to revert changes
        }
    }
    
    return false;
};

// Finish Test
const finishTest = () => {
    if (questions.length === 0) {
        if (!confirm("You haven't added any questions yet. Continue anyway?")) return;
    }

    window.location.href = `test-details.html?testId=${testId}`;
};

// Show type picker then open the question modal
const showAddQuestionModal = () => {
    document.getElementById('typePickerModal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
};

const hideTypePickerModal = () => {
    document.getElementById('typePickerModal').classList.add('hidden');
    document.body.style.overflow = 'auto';
};

const pickType = (type) => {
    hideTypePickerModal();
    quickAddQuestion(type);
};

// Add Blank Input for Fill in the Blanks
const addBlankInput = (value = '') => {
    const container = document.getElementById('blanksAnswersContainer');
    const blankCount = container.querySelectorAll('.blank-answer-row').length + 1;
    
    const blankDiv = document.createElement('div');
    blankDiv.className = 'blank-answer-row flex items-center space-x-2 mb-3';
    blankDiv.innerHTML = `
        <div class="flex-shrink-0 w-8 h-8 rounded-full bg-yellow-100 text-yellow-800 flex items-center justify-center font-semibold text-sm">
            ${blankCount}
        </div>
        <input type="text" class="blank-answer-input flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-600"
               placeholder="answer1, answer2, answer3 (comma-separated)"
               value="${value}">
        <button type="button" onclick="this.closest('.blank-answer-row').remove(); renumberBlanks();" 
                class="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-all"
                title="Remove blank">
            <i class="fas fa-trash"></i>
        </button>
    `;
    container.appendChild(blankDiv);
};

// Renumber blanks after removal
const renumberBlanks = () => {
    const blanks = document.querySelectorAll('.blank-answer-row');
    blanks.forEach((blank, index) => {
        blank.querySelector('.flex-shrink-0').textContent = index + 1;
    });
};

// Expose all interactive functions to global scope for onclick handlers
window.deleteQuestion = deleteQuestion;
window.duplicateQuestion = duplicateQuestion;
window.editQuestion = editQuestion;
window.addBlankInput = addBlankInput;
window.renumberBlanks = renumberBlanks;
window.showAIModal = showAIModal;
window.hideAIModal = hideAIModal;
window.switchAITab = switchAITab;
window.showQuestionModal = showQuestionModal;
window.hideQuestionModal = hideQuestionModal;
window.quickAddQuestion = quickAddQuestion;
window.addOption = addOption;
window.finishTest = finishTest;
window.showAddQuestionModal = showAddQuestionModal;
window.hideTypePickerModal = hideTypePickerModal;
window.pickType = pickType;

// Close modal on outside click
document.getElementById('aiModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'aiModal') hideAIModal();
});
