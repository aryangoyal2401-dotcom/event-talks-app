document.addEventListener('DOMContentLoaded', () => {
    // State Variables
    let releaseNotes = [];
    let filteredNotes = [];
    let selectedNote = null;
    let activeFilter = 'all';
    let searchQuery = '';

    // DOM Elements
    const notesGrid = document.getElementById('notes-grid');
    const loadingState = document.getElementById('loading-state');
    const errorState = document.getElementById('error-state');
    const errorMessage = document.getElementById('error-message');
    const emptyState = document.getElementById('empty-state');
    const refreshBtn = document.getElementById('refresh-btn');
    const retryBtn = document.getElementById('retry-btn');
    const clearFiltersBtn = document.getElementById('clear-filters-btn');
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search');
    const syncStatus = document.getElementById('sync-status');
    const lastUpdated = document.getElementById('last-updated');
    const pulseDot = document.querySelector('.pulse-dot');
    
    // Sidebar Filter Buttons
    const navItems = document.querySelectorAll('.nav-item');

    // Tweet Drawer Elements
    const tweetDrawer = document.getElementById('tweet-drawer');
    const closeDrawerBtn = document.getElementById('close-drawer-btn');
    const drawerBackdrop = document.getElementById('drawer-backdrop');
    const previewType = document.getElementById('preview-type');
    const previewDate = document.getElementById('preview-date');
    const previewText = document.getElementById('preview-text');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCounter = document.getElementById('char-counter');
    const charProgressCircle = document.getElementById('char-progress-circle');
    const tweetIntentBtn = document.getElementById('tweet-intent-btn');

    // Fetch Release Notes from API
    async function fetchReleaseNotes(forceRefresh = false) {
        setLoading(true);
        try {
            const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const data = await response.json();
            releaseNotes = data.notes || [];
            
            // Update Sync Status & Timestamps
            if (data.last_updated) {
                lastUpdated.textContent = `Last updated: ${data.last_updated}`;
            } else {
                lastUpdated.textContent = 'Last updated: Just now';
            }
            
            setSyncStatus('Connected', false);
            applyFilters();
        } catch (error) {
            console.error('Error fetching release notes:', error);
            setError(error.message || 'Failed to connect to the backend server.');
        }
    }

    // Set UI States
    function setLoading(isLoading) {
        if (isLoading) {
            loadingState.style.display = 'flex';
            notesGrid.style.display = 'none';
            errorState.style.display = 'none';
            emptyState.style.display = 'none';
            refreshBtn.classList.add('spinning');
            pulseDot.classList.add('loading');
            setSyncStatus('Syncing...', true);
        } else {
            loadingState.style.display = 'none';
            refreshBtn.classList.remove('spinning');
            pulseDot.classList.remove('loading');
        }
    }

    function setError(message) {
        setLoading(false);
        errorMessage.textContent = message;
        errorState.style.display = 'flex';
        notesGrid.style.display = 'none';
        emptyState.style.display = 'none';
        setSyncStatus('Sync Error', false);
    }

    function setSyncStatus(status, isLoading) {
        syncStatus.textContent = status;
        if (status === 'Connected') {
            pulseDot.style.backgroundColor = '#10b981'; // green
        } else if (status === 'Syncing...') {
            pulseDot.style.backgroundColor = '#3b82f6'; // blue
        } else {
            pulseDot.style.backgroundColor = '#ef4444'; // red
        }
    }

    // Render Release Note Cards
    function renderNotes() {
        setLoading(false);
        
        if (filteredNotes.length === 0) {
            emptyState.style.display = 'flex';
            notesGrid.style.display = 'none';
            return;
        }

        emptyState.style.display = 'none';
        notesGrid.style.display = 'grid';
        notesGrid.innerHTML = '';

        filteredNotes.forEach(note => {
            const card = document.createElement('article');
            card.className = 'note-card';
            if (selectedNote && selectedNote.link === note.link) {
                card.classList.add('selected');
            }

            const badgeClass = `badge-${note.type.toLowerCase()}`;
            const displayBadgeClass = ['feature', 'breaking', 'announcement', 'change', 'issue'].includes(note.type.toLowerCase()) 
                ? badgeClass 
                : 'badge-default';

            card.innerHTML = `
                <div class="card-header">
                    <div class="card-meta">
                        <span class="badge ${displayBadgeClass}">${note.type}</span>
                        <span class="date-stamp">${note.date}</span>
                    </div>
                    <div class="card-select-indicator"></div>
                </div>
                <div class="card-body">
                    ${note.content_html}
                </div>
            `;

            // Setup card selection handler
            card.addEventListener('click', (e) => {
                // If the user clicks on a link inside the card body, let it navigate normally without selecting the card
                if (e.target.tagName === 'A') {
                    return;
                }
                toggleCardSelection(note, card);
            });

            notesGrid.appendChild(card);
        });
    }

    // Toggle Card Selection
    function toggleCardSelection(note, cardElement) {
        const isCurrentlySelected = selectedNote && selectedNote.link === note.link;

        // Deselect all cards
        document.querySelectorAll('.note-card').forEach(card => card.classList.remove('selected'));

        if (isCurrentlySelected) {
            selectedNote = null;
            closeTweetDrawer();
        } else {
            selectedNote = note;
            cardElement.classList.add('selected');
            openTweetDrawer(note);
        }
    }

    // Open Tweet Drawer with Pre-compiled Tweet
    function openTweetDrawer(note) {
        // Set up drawer preview
        previewType.textContent = note.type;
        previewType.className = `preview-badge badge-${note.type.toLowerCase()}`;
        previewDate.textContent = note.date;
        previewText.textContent = note.content_text;

        // Generate Tweet Draft
        const draft = generateTweetDraft(note);
        tweetTextarea.value = draft;
        
        // Open drawer in UI
        tweetDrawer.classList.add('open');
        updateCharCount();
    }

    // Close Tweet Drawer
    function closeTweetDrawer() {
        tweetDrawer.classList.remove('open');
        // Deselect selected cards in DOM
        document.querySelectorAll('.note-card').forEach(card => card.classList.remove('selected'));
        selectedNote = null;
    }

    // Draft Tweet Content
    function generateTweetDraft(note) {
        const title = `📢 BigQuery ${note.type} (${note.date}):`;
        
        // Calculate remaining space for text content
        // URL is counted as 23 characters by Twitter's shortener.
        // We also have tags: " #GoogleCloud #BigQuery" (22 chars)
        // Template decoration: "📢 BigQuery  ():\n\n\n\nRead more:  #GoogleCloud #BigQuery"
        // Let's keep it safe by shortening the description if needed.
        
        const tags = `#GoogleCloud #BigQuery`;
        const link = note.link;
        
        // We budget:
        // Title: ~40-50 chars
        // Link: 23 chars (shortened)
        // Tags: 22 chars
        // Safe budget for description text is about 160 characters
        let description = note.content_text;
        if (description.length > 165) {
            description = description.substring(0, 162) + '...';
        }

        return `${title}\n\n${description}\n\nRead more: ${link}\n${tags}`;
    }

    // Character Counter & Progress ring animation
    function updateCharCount() {
        const currentText = tweetTextarea.value;
        
        // Twitter counts links as 23 characters regardless of actual length.
        // Let's identify the link in the text using regex and calculate length accordingly.
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        let twitterLength = currentText.length;
        
        const urls = currentText.match(urlRegex);
        if (urls) {
            urls.forEach(url => {
                // Deduct the actual url length and add 23
                twitterLength = twitterLength - url.length + 23;
            });
        }

        const maxChars = 280;
        const remaining = maxChars - twitterLength;
        
        charCounter.textContent = remaining;

        // Visual states of character count
        charCounter.className = '';
        if (remaining <= 20 && remaining >= 0) {
            charCounter.classList.add('warning');
        } else if (remaining < 0) {
            charCounter.classList.add('danger');
        }

        // Circular progress calculation
        const circumference = 2 * Math.PI * 14; // r=14, C=87.96 (~88)
        let progress = twitterLength / maxChars;
        if (progress > 1) progress = 1;
        if (progress < 0) progress = 0;
        
        const offset = circumference - (progress * circumference);
        charProgressCircle.style.strokeDashoffset = offset;

        // Stroke color states
        if (remaining < 0) {
            charProgressCircle.style.stroke = 'var(--color-breaking)';
        } else if (remaining <= 20) {
            charProgressCircle.style.stroke = 'var(--color-issue)';
        } else {
            charProgressCircle.style.stroke = 'var(--primary-color)';
        }

        // Enable/Disable Tweet Button
        tweetIntentBtn.disabled = remaining < 0 || twitterLength === 0;
    }

    // Filter Logic
    function applyFilters() {
        filteredNotes = releaseNotes.filter(note => {
            // Category filter
            const matchesCategory = activeFilter === 'all' || note.type.toLowerCase() === activeFilter.toLowerCase();
            
            // Search query filter
            const searchLower = searchQuery.toLowerCase();
            const matchesSearch = !searchQuery || 
                note.content_text.toLowerCase().includes(searchLower) || 
                note.type.toLowerCase().includes(searchLower) || 
                note.date.toLowerCase().includes(searchLower);
                
            return matchesCategory && matchesSearch;
        });

        // Toggle active filter info bar
        const filterBar = document.querySelector('.filter-bar');
        const activeFiltersContainer = document.getElementById('active-filters');
        
        if (activeFilter !== 'all' || searchQuery) {
            filterBar.style.display = 'flex';
            activeFiltersContainer.innerHTML = '';
            
            if (activeFilter !== 'all') {
                const badge = document.createElement('span');
                badge.className = 'active-filter-badge';
                badge.innerHTML = `Category: <strong>${activeFilter}</strong> <button id="remove-cat-filter">✕</button>`;
                activeFiltersContainer.appendChild(badge);
                
                document.getElementById('remove-cat-filter').addEventListener('click', () => {
                    setActiveTab('all');
                });
            }
            
            if (searchQuery) {
                const badge = document.createElement('span');
                badge.className = 'active-filter-badge';
                badge.innerHTML = `Search: <strong>"${searchQuery}"</strong> <button id="remove-search-filter">✕</button>`;
                activeFiltersContainer.appendChild(badge);
                
                document.getElementById('remove-search-filter').addEventListener('click', () => {
                    searchInput.value = '';
                    searchQuery = '';
                    clearSearchBtn.style.display = 'none';
                    applyFilters();
                });
            }
        } else {
            filterBar.style.display = 'none';
        }

        renderNotes();
    }

    function setActiveTab(tabName) {
        activeFilter = tabName;
        
        navItems.forEach(item => {
            if (item.dataset.tab.toLowerCase() === tabName.toLowerCase()) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }
        });

        applyFilters();
    }

    // Event Listeners
    refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
    retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
    
    clearFiltersBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        setActiveTab('all');
    });

    document.getElementById('reset-filters').addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        setActiveTab('all');
    });

    // Sidebar navigation filter trigger
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            setActiveTab(item.dataset.tab);
        });
    });

    // Search events
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim();
        if (searchQuery) {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }
        applyFilters();
    });

    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        applyFilters();
    });

    // Composer input event
    tweetTextarea.addEventListener('input', updateCharCount);

    // Drawer closing events
    closeDrawerBtn.addEventListener('click', closeTweetDrawer);
    drawerBackdrop.addEventListener('click', closeTweetDrawer);
    
    // Tweet Share Intent Trigger
    tweetIntentBtn.addEventListener('click', () => {
        const text = tweetTextarea.value;
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    });

    // Initial Load
    fetchReleaseNotes(false);
});
