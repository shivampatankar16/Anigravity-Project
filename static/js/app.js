/**
 * BigQuery Release Pulse - Frontend Logic
 * Implements data fetching, search & filtering, selection, and X/Twitter drafting.
 */

// Application State
let releaseNotes = [];
let filteredNotes = [];
let selectedNoteId = null;
let currentTemplate = 'announcement'; // 'announcement', 'insight', 'short'
let activeHashtags = new Set(['#BigQuery', '#GCP', '#GoogleCloud']);

// DOM Elements
const feedContainer = document.getElementById('feed-container');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search-btn');
const typeFilter = document.getElementById('type-filter');
const themeToggle = document.getElementById('theme-toggle');
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');
const forceRefreshSidebar = document.getElementById('force-refresh-sidebar');
const resultsCount = document.getElementById('results-count');
const lastSyncTime = document.getElementById('last-sync-time');
const cacheStatusText = document.getElementById('cache-status-text');

// States
const loadingState = document.getElementById('loading-state');
const emptyState = document.getElementById('empty-state');
const appMain = document.querySelector('.app-main');

// Sidebar Composer Elements
const composerSidebar = document.getElementById('composer-sidebar');
const closeComposerBtn = document.getElementById('close-composer-btn');
const composerEmptyState = document.getElementById('composer-empty-state');
const composerActiveState = document.getElementById('composer-active-state');
const previewType = document.getElementById('preview-type');
const previewDate = document.getElementById('preview-date');
const previewDesc = document.getElementById('preview-desc');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCounter = document.getElementById('char-counter');
const charProgress = document.getElementById('char-progress');
const charWarning = document.getElementById('char-warning');
const templateButtons = document.querySelectorAll('.template-btn');
const hashtagPills = document.querySelectorAll('.hashtag-pill');
const copyDraftBtn = document.getElementById('copy-draft-btn');
const tweetBtn = document.getElementById('tweet-btn');
const resetFiltersBtn = document.getElementById('reset-filters-btn');

// Stats Counters
const countFeature = document.getElementById('count-feature');
const countChanged = document.getElementById('count-changed');
const countDeprecated = document.getElementById('count-deprecated');
const countIssue = document.getElementById('count-issue');
const statItems = document.querySelectorAll('.stat-item');

// Toast Notification
const toastNotification = document.getElementById('toast-notification');
const toastMessage = document.getElementById('toast-message');

/* ==========================================================================
   Initialization & Theme Setup
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
    setupTheme();
    fetchReleaseNotes();
    setupEventListeners();
});

// Setup Dark/Light Theme from localStorage
function setupTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    if (savedTheme === 'light') {
        document.body.classList.remove('dark-theme');
        document.body.classList.add('light-theme');
    } else {
        document.body.classList.add('dark-theme');
        document.body.classList.remove('light-theme');
    }
}

// Toggle Theme
function toggleTheme() {
    if (document.body.classList.contains('dark-theme')) {
        document.body.classList.remove('dark-theme');
        document.body.classList.add('light-theme');
        localStorage.setItem('theme', 'light');
        showToast('Switched to Light Theme');
    } else {
        document.body.classList.remove('light-theme');
        document.body.classList.add('dark-theme');
        localStorage.setItem('theme', 'dark');
        showToast('Switched to Dark Theme');
    }
}

/* ==========================================================================
   Data Fetching
   ========================================================================== */
async function fetchReleaseNotes(forceRefresh = false) {
    showLoading(true);
    refreshIcon.classList.add('spinning');
    
    const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
    
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.success) {
            releaseNotes = data.items;
            
            // Format Cached Time
            const syncDate = new Date(data.cached_at * 1000);
            lastSyncTime.textContent = syncDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            
            if (data.is_fresh) {
                cacheStatusText.textContent = "Live Feed Sync";
                showToast("Fresh release notes loaded");
            } else {
                cacheStatusText.textContent = "Cached Feed";
            }
            
            updateStatsCounters();
            applyFiltersAndSearch();
        } else {
            throw new Error(data.error || "Failed to load release notes");
        }
    } catch (error) {
        console.error("Fetch error:", error);
        showToast(`Error: ${error.message}`, true);
        cacheStatusText.textContent = "Connection Error";
        
        // Hide loader even on failure
        showLoading(false);
        if (releaseNotes.length === 0) {
            showEmptyState(true);
        }
    } finally {
        refreshIcon.classList.remove('spinning');
    }
}

function showLoading(isLoading) {
    if (isLoading) {
        loadingState.style.display = 'flex';
        feedContainer.style.display = 'none';
        emptyState.style.display = 'none';
    } else {
        loadingState.style.display = 'none';
        feedContainer.style.display = 'flex';
    }
}

function showEmptyState(isEmpty) {
    if (isEmpty) {
        emptyState.style.display = 'flex';
        feedContainer.style.display = 'none';
    } else {
        emptyState.style.display = 'none';
        feedContainer.style.display = 'flex';
    }
}

/* ==========================================================================
   Rendering & Card Construction
   ========================================================================== */
function renderFeed() {
    feedContainer.innerHTML = '';
    
    if (filteredNotes.length === 0) {
        showLoading(false);
        showEmptyState(true);
        resultsCount.textContent = "0 items";
        return;
    }
    
    showEmptyState(false);
    showLoading(false);
    resultsCount.textContent = `${filteredNotes.length} item${filteredNotes.length > 1 ? 's' : ''}`;
    
    filteredNotes.forEach(note => {
        const card = createNoteCard(note);
        feedContainer.appendChild(card);
    });
}

function createNoteCard(note) {
    const card = document.createElement('div');
    card.className = `note-card ${selectedNoteId === note.id ? 'selected' : ''}`;
    card.id = `card-${note.id}`;
    
    // Determine class and custom tag color style
    const typeLower = note.type.toLowerCase();
    let badgeClass = 'general';
    let tagColor = 'var(--color-general)';
    
    if (typeLower.includes('feature')) {
        badgeClass = 'feature';
        tagColor = 'var(--color-feature)';
    } else if (typeLower.includes('change')) {
        badgeClass = 'changed';
        tagColor = 'var(--color-changed)';
    } else if (typeLower.includes('deprecat')) {
        badgeClass = 'deprecated';
        tagColor = 'var(--color-deprecated)';
    } else if (typeLower.includes('issue') || typeLower.includes('bug') || typeLower.includes('fix')) {
        badgeClass = 'issue';
        tagColor = 'var(--color-issue)';
    }
    
    card.style.setProperty('--tag-color', tagColor);
    
    // Re-route links to open in a new tab
    let cleanedHtml = note.html;
    cleanedHtml = cleanedHtml.replace(/<a\s+/g, '<a target="_blank" rel="noopener noreferrer" ');

    card.innerHTML = `
        <div class="note-card-header">
            <div class="badge-and-date">
                <span class="type-badge ${badgeClass}">${note.type}</span>
                <span class="card-date">${note.date}</span>
            </div>
            <div class="card-actions-top">
                <button class="card-action-icon-btn copy-link-btn" title="Copy Direct Link" data-link="${note.link}">
                    <i class="fa-solid fa-link"></i>
                </button>
                <button class="card-action-icon-btn tweet-select-btn ${selectedNoteId === note.id ? 'active-tweet' : ''}" title="Draft Tweet">
                    <i class="fa-brands fa-x-twitter"></i>
                </button>
            </div>
        </div>
        <div class="note-card-body">
            ${cleanedHtml}
        </div>
        <div class="note-card-footer">
            <span class="card-author"><i class="fa-brands fa-google"></i> Google Cloud</span>
            <div class="card-buttons">
                <button class="card-btn details-btn"><i class="fa-solid fa-expand"></i> Details</button>
                <button class="card-btn x-tweet-btn"><i class="fa-brands fa-x-twitter"></i> Tweet</button>
            </div>
        </div>
    `;
    
    // Add Click listener to the entire card to Select it
    card.addEventListener('click', (e) => {
        // Avoid selecting if clicking anchor tag or buttons
        if (e.target.tagName === 'A' || e.target.closest('a') || e.target.closest('.card-action-icon-btn') || e.target.closest('.card-btn')) {
            return;
        }
        selectNote(note.id);
    });
    
    // Copy Link button listener
    const copyLinkBtn = card.querySelector('.copy-link-btn');
    copyLinkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(note.link)
            .then(() => showToast("Release note link copied to clipboard"))
            .catch(() => showToast("Failed to copy link", true));
    });

    // Top Right Tweet Select Button
    const tweetSelectBtn = card.querySelector('.tweet-select-btn');
    tweetSelectBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectNote(note.id);
    });
    
    // Footer Details Button
    const detailsBtn = card.querySelector('.details-btn');
    detailsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.open(note.link, '_blank');
    });

    // Footer Tweet Button
    const tweetFooterBtn = card.querySelector('.x-tweet-btn');
    tweetFooterBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectNote(note.id);
    });
    
    return card;
}

/* ==========================================================================
   Filtering & Search Logic
   ========================================================================== */
function applyFiltersAndSearch() {
    const query = searchInput.value.toLowerCase().trim();
    const typeVal = typeFilter.value.toUpperCase();
    
    filteredNotes = releaseNotes.filter(note => {
        // 1. Type Filter
        const noteType = note.type.toUpperCase();
        let matchesType = false;
        
        if (typeVal === 'ALL') {
            matchesType = true;
        } else if (typeVal === 'FEATURE' && noteType.includes('FEATURE')) {
            matchesType = true;
        } else if (typeVal === 'CHANGED' && noteType.includes('CHANGED')) {
            matchesType = true;
        } else if (typeVal === 'DEPRECATED' && noteType.includes('DEPRECATED')) {
            matchesType = true;
        } else if (typeVal === 'ISSUE' && (noteType.includes('ISSUE') || noteType.includes('BUG') || noteType.includes('FIX'))) {
            matchesType = true;
        } else if (typeVal === 'GENERAL' && noteType === 'GENERAL') {
            matchesType = true;
        }
        
        // 2. Keyword Search
        let matchesSearch = true;
        if (query) {
            const inDate = note.date.toLowerCase().includes(query);
            const inType = note.type.toLowerCase().includes(query);
            const inText = note.text.toLowerCase().includes(query);
            matchesSearch = inDate || inType || inText;
        }
        
        return matchesType && matchesSearch;
    });
    
    // Render the feed
    renderFeed();
    
    // Check if the currently selected note is still visible, if not we can hide or keep sidebar
    if (selectedNoteId) {
        const isStillVisible = filteredNotes.some(note => note.id === selectedNoteId);
        if (!isStillVisible) {
            // Unselect if no longer in filtered set
            unselectNote();
        }
    }
}

function updateStatsCounters() {
    let featureCount = 0;
    let changedCount = 0;
    let deprecatedCount = 0;
    let issueCount = 0;
    
    releaseNotes.forEach(note => {
        const typeUpper = note.type.toUpperCase();
        if (typeUpper.includes('FEATURE')) featureCount++;
        else if (typeUpper.includes('CHANGED')) changedCount++;
        else if (typeUpper.includes('DEPRECATED')) deprecatedCount++;
        else if (typeUpper.includes('ISSUE') || typeUpper.includes('BUG') || typeUpper.includes('FIX')) issueCount++;
    });
    
    countFeature.textContent = featureCount;
    countChanged.textContent = changedCount;
    countDeprecated.textContent = deprecatedCount;
    countIssue.textContent = issueCount;
}

/* ==========================================================================
   Selection & Tweet Drafting (Sidebar)
   ========================================================================== */
function selectNote(noteId) {
    // If it is already selected, let's keep it open but update details
    const prevSelectedCard = document.querySelector('.note-card.selected');
    if (prevSelectedCard) {
        prevSelectedCard.classList.remove('selected');
        const prevTweetBtn = prevSelectedCard.querySelector('.tweet-select-btn');
        if (prevTweetBtn) prevTweetBtn.classList.remove('active-tweet');
    }
    
    selectedNoteId = noteId;
    
    const note = releaseNotes.find(n => n.id === noteId);
    if (!note) return;
    
    const card = document.getElementById(`card-${noteId}`);
    if (card) {
        card.classList.add('selected');
        const tweetBtn = card.querySelector('.tweet-select-btn');
        if (tweetBtn) tweetBtn.classList.add('active-tweet');
    }
    
    // Open Sidebar Composer
    composerSidebar.classList.add('open');
    appMain.classList.add('composer-open');
    composerEmptyState.style.display = 'none';
    composerActiveState.style.display = 'flex';
    
    // Fill Preview Card
    previewType.textContent = note.type;
    previewDate.textContent = note.date;
    previewDesc.textContent = note.text;
    
    // Set Preview Custom Colors based on type
    const typeLower = note.type.toLowerCase();
    let previewColor = 'var(--color-primary)';
    let previewBadgeColor = 'var(--color-primary)';
    
    if (typeLower.includes('feature')) {
        previewColor = 'var(--color-feature-border)';
        previewBadgeColor = 'var(--color-feature)';
    } else if (typeLower.includes('change')) {
        previewColor = 'var(--color-changed-border)';
        previewBadgeColor = 'var(--color-changed)';
    } else if (typeLower.includes('deprecat')) {
        previewColor = 'var(--color-deprecated-border)';
        previewBadgeColor = 'var(--color-deprecated)';
    } else if (typeLower.includes('issue') || typeLower.includes('bug') || typeLower.includes('fix')) {
        previewColor = 'var(--color-issue-border)';
        previewBadgeColor = 'var(--color-issue)';
    }
    
    composerActiveState.style.setProperty('--preview-border-color', previewColor);
    composerActiveState.style.setProperty('--preview-badge-color', previewBadgeColor);
    
    // Generate Draft
    generateTweetDraft();
}

function unselectNote() {
    const prevSelectedCard = document.querySelector('.note-card.selected');
    if (prevSelectedCard) {
        prevSelectedCard.classList.remove('selected');
        const prevTweetBtn = prevSelectedCard.querySelector('.tweet-select-btn');
        if (prevTweetBtn) prevTweetBtn.classList.remove('active-tweet');
    }
    
    selectedNoteId = null;
    composerSidebar.classList.remove('open');
    appMain.classList.remove('composer-open');
    composerEmptyState.style.display = 'flex';
    composerActiveState.style.display = 'none';
}

function generateTweetDraft() {
    if (!selectedNoteId) return;
    
    const note = releaseNotes.find(n => n.id === selectedNoteId);
    if (!note) return;
    
    const hashtagsStr = Array.from(activeHashtags).join(' ');
    let textDraft = '';
    
    // Limit note details text to avoid blowing up the 280 limits
    let truncatedText = note.text;
    // We want the text to fit, so let's pre-estimate remaining space.
    // Limit description to 160 chars in draft initially
    if (truncatedText.length > 150) {
        truncatedText = truncatedText.substring(0, 147) + '...';
    }
    
    switch (currentTemplate) {
        case 'announcement':
            textDraft = `🚀 New BigQuery Update!\n\n[${note.type}]: ${truncatedText}\n\nRead details: ${note.link}\n\n${hashtagsStr}`;
            break;
        case 'insight':
            textDraft = `💡 BigQuery Cloud Insights:\n\n${truncatedText}\n\nFull release notes at: ${note.link}\n\n${hashtagsStr}`;
            break;
        case 'short':
            textDraft = `BigQuery [${note.type}]: ${truncatedText} ${note.link} ${hashtagsStr}`;
            break;
    }
    
    tweetTextarea.value = textDraft;
    updateCharacterCount();
}

function updateCharacterCount() {
    const length = tweetTextarea.value.length;
    charCounter.textContent = `${length} / 280`;
    
    // Progress Bar percentage
    const percent = Math.min((length / 280) * 100, 100);
    charProgress.style.width = `${percent}%`;
    
    // Progress classes
    charProgress.className = 'progress-bar';
    charCounter.className = 'char-counter';
    charWarning.style.display = 'none';
    
    if (length > 280) {
        charProgress.classList.add('error');
        charCounter.classList.add('over-limit');
        charWarning.style.display = 'block';
    } else if (length > 250) {
        charProgress.classList.add('warning');
        charCounter.classList.add('near-limit');
    } else {
        charProgress.style.backgroundColor = 'var(--color-general)';
    }
}

/* ==========================================================================
   Event Handlers Setup
   ========================================================================== */
function setupEventListeners() {
    // Theme Switcher
    themeToggle.addEventListener('click', toggleTheme);
    
    // Search Input listeners
    searchInput.addEventListener('input', () => {
        if (searchInput.value.trim().length > 0) {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }
        applyFiltersAndSearch();
    });
    
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        clearSearchBtn.style.display = 'none';
        applyFiltersAndSearch();
        searchInput.focus();
    });
    
    // Type Filter Select listener
    typeFilter.addEventListener('change', applyFiltersAndSearch);
    
    // Reset Filters button (in Empty State)
    resetFiltersBtn.addEventListener('click', () => {
        searchInput.value = '';
        clearSearchBtn.style.display = 'none';
        typeFilter.value = 'ALL';
        applyFiltersAndSearch();
    });
    
    // Refresh buttons
    refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
    forceRefreshSidebar.addEventListener('click', () => fetchReleaseNotes(true));
    
    // Close Composer drawer
    closeComposerBtn.addEventListener('click', unselectNote);
    
    // Textarea editing update character count
    tweetTextarea.addEventListener('input', updateCharacterCount);
    
    // Template Selector button clicks
    templateButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            templateButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTemplate = btn.dataset.template;
            generateTweetDraft();
            showToast(`Applied ${btn.textContent.trim()} Template`);
        });
    });
    
    // Hashtag Pill toggle clicks
    hashtagPills.forEach(pill => {
        pill.addEventListener('click', () => {
            const hashtag = pill.dataset.hashtag;
            if (activeHashtags.has(hashtag)) {
                activeHashtags.delete(hashtag);
                pill.classList.remove('active');
            } else {
                activeHashtags.add(hashtag);
                pill.classList.add('active');
            }
            generateTweetDraft();
        });
    });
    
    // Sidebar Statistics clicks -> Filters the feed!
    statItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetType = item.dataset.type;
            typeFilter.value = targetType;
            applyFiltersAndSearch();
            showToast(`Filtering by type: ${targetType}`);
            
            // Scroll back to top of feed
            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        });
    });

    // Copy Draft Button click
    copyDraftBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(tweetTextarea.value)
            .then(() => showToast("Tweet draft copied to clipboard!"))
            .catch(() => showToast("Failed to copy draft", true));
    });
    
    // Tweet Button click (X Intent)
    tweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value;
        const encodedText = encodeURIComponent(text);
        const url = `https://twitter.com/intent/tweet?text=${encodedText}`;
        window.open(url, '_blank');
        showToast("Opening X / Twitter...");
    });
}

/* ==========================================================================
   Helper Utilities
   ========================================================================== */
let toastTimeout;
function showToast(message, isError = false) {
    clearTimeout(toastTimeout);
    
    toastMessage.textContent = message;
    
    if (isError) {
        toastNotification.style.borderColor = 'var(--color-issue)';
        toastNotification.querySelector('i').className = 'fa-solid fa-circle-exclamation';
        toastNotification.querySelector('i').style.color = 'var(--color-issue)';
    } else {
        toastNotification.style.borderColor = 'var(--color-primary)';
        toastNotification.querySelector('i').className = 'fa-solid fa-circle-info';
        toastNotification.querySelector('i').style.color = 'var(--color-primary)';
    }
    
    toastNotification.style.display = 'flex';
    
    toastTimeout = setTimeout(() => {
        toastNotification.style.display = 'none';
    }, 4000);
}
