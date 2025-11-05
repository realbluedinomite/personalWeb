// Chat functionality
const chatLog = document.getElementById('chatLog');
const chatForm = document.getElementById('chatForm');
const messageInput = document.getElementById('messageInput');
const assistantWrapper = document.getElementById('assistantWrapper');
const assistantToggle = document.getElementById('assistantToggle');
const assistantClose = document.getElementById('assistantClose');

// Theme switching
const themeToggle = document.getElementById('themeToggle');
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');

// Store conversation history
let conversation = [];
let captchaGatePassed = false;
let pendingAuthMode = 'signup';

if (googleSignInButton) {
  googleSignInButton.disabled = true;
}

const PROFILE_STORAGE_KEY = 'adiyskProfiles';

function serializeContext() {
  const sections = Array.from(document.querySelectorAll('[data-site-section]'));
  return sections.map((section, index) => ({
    index,
    title: section.getAttribute('data-section-title') || '',
    text: section.innerText.replace(/\s+/g, ' ').trim().slice(0, 1200),
  }));
}

const siteContext = serializeContext();

function ensureVisible() {
  assistantWrapper?.classList.remove('collapsed');
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('adiyskTheme', theme);
  if (themeToggle) {
    themeToggle.setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
    themeToggle.querySelector('.theme-toggle__icon').textContent = theme === 'light' ? '☀️' : '🌙';
  }
}

function initializeTheme() {
  const stored = localStorage.getItem('adiyskTheme');
  const defaultTheme = stored || (prefersDark.matches ? 'dark' : 'dark');
  applyTheme(defaultTheme);
}

function loadProfiles() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (error) {
    console.warn('Failed to load profile cache', error);
    return {};
  }
}

function saveProfiles(profiles) {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profiles));
  } catch (error) {
    console.warn('Failed to persist profile cache', error);
  }
}

function normalizeUsername(username) {
  return username?.trim().toLowerCase() || '';
}

function buildProfileFromForm() {
  const firstName = signupFirstNameInput?.value.trim();
  const lastName = signupLastNameInput?.value.trim();
  const username = normalizeUsername(signupUsernameInput?.value);

  return {
    firstName: firstName || '',
    lastName: lastName || '',
    username,
    fullName: [firstName, lastName].filter(Boolean).join(' '),
  };
}

function buildEmailFromUsername(username) {
  const normalized = normalizeUsername(username);
  if (!normalized) return '';
  if (normalized.includes('@')) return normalized;
  return `${normalized}@adiysk.com`;
}

function applyProfileUI({ fullName, username }) {
  const initials = fullName
    ? fullName
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : username?.charAt(0)?.toUpperCase() || 'A';

  profileInitial && (profileInitial.textContent = initials);
  profileNameLabel && (profileNameLabel.textContent = fullName || 'Adiysk member');
  profileUsernameLabel && (profileUsernameLabel.textContent = username ? `@${username}` : '');
}

function toggleProfileMenu(forceState) {
  if (!profileMenuWrapper || !profileMenu || !profileButton) return;
  const isOpen =
    typeof forceState === 'boolean' ? forceState : profileMenu.classList.contains('hidden');

  profileMenu.classList.toggle('hidden', !isOpen);
  profileButton.setAttribute('aria-expanded', String(isOpen));
}

function closeProfileMenuOnOutsideClick(event) {
  if (!profileMenuWrapper || !profileMenu) return;
  if (profileMenuWrapper.contains(event.target)) return;
  toggleProfileMenu(false);
  document.removeEventListener('click', closeProfileMenuOnOutsideClick);
  document.removeEventListener('keydown', closeProfileMenuOnEscape);
}

function closeProfileMenuOnEscape(event) {
  if (event.key !== 'Escape') return;
  toggleProfileMenu(false);
  document.removeEventListener('click', closeProfileMenuOnOutsideClick);
  document.removeEventListener('keydown', closeProfileMenuOnEscape);
}

function handleRecaptchaSuccess(mode, token) {
  recaptchaTokens[mode] = token;
  if (recaptchaErrors[mode]) {
    recaptchaErrors[mode].textContent = '';
  }

  if (mode === 'gate' && captchaProceed) {
    captchaProceed.disabled = false;
  }
}

function handleRecaptchaExpired(mode) {
  recaptchaTokens[mode] = null;
  if (recaptchaErrors[mode]) {
    recaptchaErrors[mode].textContent = 'Please verify you are not a robot.';
  }

  if (mode === 'gate' && captchaProceed) {
    captchaProceed.disabled = true;
  }
}

function resetRecaptcha(mode) {
  recaptchaTokens[mode] = null;
  if (recaptchaErrors[mode]) {
    recaptchaErrors[mode].textContent = '';
  }
  if (recaptchaWidgetIds[mode] !== null && window.grecaptcha?.reset) {
    window.grecaptcha.reset(recaptchaWidgetIds[mode]);
  }

  if (mode === 'gate' && captchaProceed) {
    captchaProceed.disabled = true;
  }
}

function loadRecaptchaScript() {
  if (recaptchaScriptPromise) return recaptchaScriptPromise;
  recaptchaScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = (error) => reject(error);
    document.head.appendChild(script);
  });
  return recaptchaScriptPromise;
}

function ensureRecaptcha(mode) {
  const hostModal = mode === 'gate' ? captchaModal : authModal;
  if (!hostModal) return;
  if (!recaptchaPlaceholders[mode]) return;
  const siteKey = hostModal.dataset.recaptchaKey;
  if (!siteKey) return;

  if (recaptchaWidgetIds[mode] !== null && window.grecaptcha) {
    return;
  }

  loadRecaptchaScript()
    .then(() => {
      if (!window.grecaptcha) return;
      if (recaptchaWidgetIds[mode] !== null) return;
      recaptchaWidgetIds[mode] = window.grecaptcha.render(recaptchaPlaceholders[mode], {
        sitekey: siteKey,
        callback: (token) => handleRecaptchaSuccess(mode, token),
        'expired-callback': () => handleRecaptchaExpired(mode),
      });
    })
    .catch((error) => {
      console.error('Failed to load reCAPTCHA:', error);
      if (recaptchaErrors[mode]) {
        recaptchaErrors[mode].textContent = 'Unable to load verification. Please try again.';
      }
    });
}

if (assistantToggle && assistantWrapper) {
  assistantToggle.addEventListener('click', () => {
    assistantWrapper.classList.toggle('collapsed');
    if (!assistantWrapper.classList.contains('collapsed')) {
      messageInput?.focus();
    }
  });
}

assistantClose?.addEventListener('click', () => {
  assistantWrapper?.classList.add('collapsed');
});

function resetAuthErrors() {
  if (signinError) signinError.textContent = '';
  if (signupError) signupError.textContent = '';
}

function setAuthMode(mode = 'signin') {
  if (signinForm) signinForm.classList.toggle('hidden', mode !== 'signin');
  if (signupForm) signupForm.classList.toggle('hidden', mode !== 'signup');

  if (authModalHeading && authSubheading) {
    if (mode === 'signin') {
      authModalHeading.textContent = 'Welcome back';
      authSubheading.textContent = 'Enter your details to get back into Adiysk.';
    } else {
      authModalHeading.textContent = 'Create your Adiysk account';
      authSubheading.textContent = 'Start here to unlock the full Adiysk experience.';
    }
  }

  if (googleSignInButton) {
    googleSignInButton.disabled = false;
  }
}

function openAuth(mode = 'signup') {
  resetAuthErrors();
  setAuthMode(mode);
  authOverlay?.classList.remove('hidden');
  authModal?.classList.remove('hidden');

  if (!hasFirebaseConfig) {
    const warning =
      'Authentication requires valid Firebase credentials. Update window.__FIREBASE_CONFIG in index.html.';
    showAuthError(signinError, warning);
    showAuthError(signupError, warning);
    if (googleSignInButton) {
      googleSignInButton.disabled = true;
    }
  } else if (googleSignInButton) {
    googleSignInButton.disabled = false;
  }

  queueMicrotask(() => {
    if (mode === 'signin') {
      signinUsernameInput?.focus();
    } else {
      signupNameInput?.focus();
    }
  });
}

function closeAuth() {
  authOverlay?.classList.add('hidden');
  authModal?.classList.add('hidden');
}

function openCaptchaGate(mode = 'signup') {
  pendingAuthMode = mode;
  captchaOverlay?.classList.remove('hidden');
  captchaModal?.classList.remove('hidden');
  ensureRecaptcha('gate');
  if (googleSignInButton) {
    googleSignInButton.disabled = true;
  }
}

function closeCaptchaGate() {
  captchaOverlay?.classList.add('hidden');
  captchaModal?.classList.add('hidden');
  if (googleSignInButton && !authModal?.classList.contains('hidden')) {
    googleSignInButton.disabled = false;
  }
}

authTrigger?.addEventListener('click', async () => {
  if (!authModal) return;

  if (hasFirebaseConfig) {
    try {
      const state = await ensureFirebase();
      if (state.auth?.currentUser) {
        window.location.assign('dashboard.html');
        return;
      }
    } catch (error) {
      console.error('Failed to initialize Firebase:', error);
      showAuthError(signinError, error);
      showAuthError(signupError, error);
    }
  }

  if (captchaGatePassed) {
    openAuth('signup');
  } else {
    openCaptchaGate('signup');
  }
});

authClose?.addEventListener('click', closeAuth);
authOverlay?.addEventListener('click', closeAuth);
captchaClose?.addEventListener('click', () => {
  closeCaptchaGate();
  resetRecaptcha('gate');
});
captchaOverlay?.addEventListener('click', () => {
  closeCaptchaGate();
  resetRecaptcha('gate');
});

captchaProceed?.addEventListener('click', () => {
  if (!recaptchaTokens.gate) {
    if (recaptchaErrors.gate) {
      recaptchaErrors.gate.textContent = 'Please complete the verification first.';
    }
    ensureRecaptcha('gate');
    return;
  }

  captchaGatePassed = true;
  closeCaptchaGate();
  resetRecaptcha('gate');
  openAuth(pendingAuthMode);
  if (googleSignInButton) {
    googleSignInButton.disabled = false;
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!authModal?.classList.contains('hidden')) {
      closeAuth();
    }
    if (!captchaModal?.classList.contains('hidden')) {
      closeCaptchaGate();
      resetRecaptcha('gate');
    }
  }
});

function parseFirebaseError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'That email address looks invalid. Please try again.';
    case 'auth/user-not-found':
      return 'No account found. Try creating one instead.';
    case 'auth/wrong-password':
      return 'Incorrect password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists for that email.';
    case 'auth/weak-password':
      return 'Please use a stronger password (at least 6 characters).';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in popup was closed before completing.';
    case 'auth/unauthorized-domain':
      return 'Google sign-in is not enabled for this domain. Add the domain in Firebase Authentication settings.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Google sign-in requires a browser environment that supports popups. Check Firebase configuration.';
    case 'auth/configuration-not-found':
      return 'Google sign-in provider is not configured. Enable it in Firebase Authentication settings.';
  }
}

function showAuthError(target, error) {
  if (!target) return;
  target.textContent = typeof error === 'string' ? error : parseFirebaseError(error);
}

function isDashboard() {
  return window.location.pathname.endsWith('dashboard.html');
}

function formatDateForDashboard(date) {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function updateDashboardContext(user) {
  const dashboardDate = document.getElementById('dashboardDate');
  const dashboardGreeting = document.getElementById('dashboardGreeting');

  if (dashboardDate) {
    dashboardDate.textContent = formatDateForDashboard(new Date());
  }

  if (dashboardGreeting) {
    const profiles = loadProfiles();
    const cacheKey = user?.email || user?.uid;
    const cachedProfile = cacheKey ? profiles[cacheKey] : null;
    const name = cachedProfile?.fullName || user?.displayName || user?.email?.split('@')[0] || 'there';
    dashboardGreeting.textContent = `Welcome back, ${name}`;
  }

  dashboardGuard?.classList.add('hidden');
}

function handleAuthChange(user) {
  if (user) {
    const profiles = loadProfiles();
    const cacheKey = user.email || user.uid;
    const cachedProfile = cacheKey ? profiles[cacheKey] : null;
    const derivedName = cachedProfile?.fullName || user.displayName || user.email?.split('@')[0] || 'there';

    if (isDashboard()) {
      updateDashboardContext(user);
    } else {
      authGreeting?.classList.remove('hidden');
      if (authGreeting) authGreeting.textContent = `Hi, ${derivedName}!`;
      if (authTrigger) authTrigger.classList.add('hidden');
      profileMenuWrapper?.classList.remove('hidden');
      applyProfileUI({
        fullName: cachedProfile?.fullName || user.displayName || '',
        username: cachedProfile?.username || user.email?.split('@')[0] || '',
      });
      closeAuth();
      if (!isDashboard()) {
        window.location.assign('dashboard.html');
      }
      return;
    }
  } else {
    if (isDashboard()) {
      dashboardGuard?.classList.remove('hidden');
      return;
    }

    authGreeting?.classList.add('hidden');
    if (authGreeting) authGreeting.textContent = '';
    if (authTrigger) authTrigger.classList.remove('hidden');
    profileMenuWrapper?.classList.add('hidden');
    toggleProfileMenu(false);
    captchaGatePassed = false;
  }
}

profileLogoutButton?.addEventListener('click', async () => {
  try {
    const state = await ensureFirebase();
    await state.modules.signOut(state.auth);
  } catch (error) {
    console.error('Failed to sign out:', error);
  }
});

const dashboardLogout = document.getElementById('dashboardLogout');
dashboardLogout?.addEventListener('click', async () => {
  try {
    const state = await ensureFirebase();
    await state.modules.signOut(state.auth);
  } catch (error) {
    console.error('Failed to sign out:', error);
  }
});

dashboardGuardHome?.addEventListener('click', () => {
  window.location.assign('index.html');
});

if (isDashboard()) {
  ensureFirebase().catch((error) => {
    console.error('Dashboard initialization failed:', error);
  });
}

async function ensureFirebase() {
  if (firebaseState.ready) {
    return firebaseState;
  }

  if (!hasFirebaseConfig) {
    throw new Error('Firebase configuration missing.');
  }

  const [{ initializeApp }, authModule] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js'),
  ]);

  const app = initializeApp(window.__FIREBASE_CONFIG);
  const auth = authModule.getAuth(app);

  authModule.onAuthStateChanged(auth, handleAuthChange);

  firebaseState.ready = true;
  firebaseState.auth = auth;
  firebaseState.modules = authModule;

  return firebaseState;
}

signinForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  resetAuthErrors();

  const email = buildEmailFromUsername(signinUsernameInput?.value);
  const password = signinPasswordInput?.value || '';

  try {
    const state = await ensureFirebase();
    const submitButton = signinForm.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;

    await state.modules.signInWithEmailAndPassword(state.auth, email, password);
  } catch (error) {
    showAuthError(signinError, error);
  } finally {
    const submitButton = signinForm.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = false;
  }
});

signupForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  resetAuthErrors();

  const profile = buildProfileFromForm();
  const email = signupEmailInput?.value.trim() || '';
  const password = signupPasswordInput?.value || '';

  try {
    const state = await ensureFirebase();
    const submitButton = signupForm.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;

    const credential = await state.modules.createUserWithEmailAndPassword(
      state.auth,
      email,
      password
    );

    if (credential.user) {
      const displayName = profile.fullName || profile.username || email;
      await state.modules.updateProfile(credential.user, { displayName });

      const profiles = loadProfiles();
      const cacheKey = credential.user.email || credential.user.uid;
      profiles[cacheKey] = profile;
      saveProfiles(profiles);
      applyProfileUI({ fullName: profile.fullName, username: profile.username });
    }

    showAuthError(signupError, '');
    resetRecaptcha('signup');
  } catch (error) {
    showAuthError(signupError, error);
  } finally {
    const submitButton = signupForm.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = false;
  }
});

googleSignInButton?.addEventListener('click', async () => {
  resetAuthErrors();
  try {
    const state = await ensureFirebase();
    googleSignInButton.disabled = true;

    const provider = new state.modules.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    await state.modules.signInWithPopup(state.auth, provider);
  } catch (error) {
    showAuthError(signinError, error);
  } finally {
    googleSignInButton.disabled = !hasFirebaseConfig;
  }
});

if (!isDashboard()) {
  handleAuthChange(null);
}
setAuthMode('signup');

showSigninLink?.addEventListener('click', () => {
  setAuthMode('signin');
});

showStartLink?.addEventListener('click', () => {
  setAuthMode('signup');
});

// Apply theme to the page
function applyTheme(theme) {
  if (theme === 'dark') {
    document.documentElement.classList.add('dark-theme');
    if (themeToggle) {
      themeToggle.querySelector('.theme-toggle__icon').textContent = '☀️';
    }
  } else {
    document.documentElement.classList.remove('dark-theme');
    if (themeToggle) {
      themeToggle.querySelector('.theme-toggle__icon').textContent = '🌙';
    }
  }
}

// Initialize theme
function initializeTheme() {
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme) {
    applyTheme(savedTheme);
  } else {
    applyTheme(prefersDark.matches ? 'dark' : 'light');
  }
}

// Set up theme toggle
if (themeToggle) {
  themeToggle.addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark-theme');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    applyTheme(isDark ? 'dark' : 'light');
  });
}

// Listen for system theme changes
prefersDark.addEventListener('change', (e) => {
  if (!localStorage.getItem('theme')) {
    applyTheme(e.matches ? 'dark' : 'light');
  }
});

// Initialize chat functionality
function initializeChat() {
  if (!assistantWrapper || !assistantToggle) return;
  
  // Toggle chat visibility
  assistantToggle.addEventListener('click', () => {
    assistantWrapper.classList.toggle('collapsed');
    if (!assistantWrapper.classList.contains('collapsed') && messageInput) {
      messageInput.focus();
    }
  });
  
  // Close chat
  if (assistantClose) {
    assistantClose.addEventListener('click', () => {
      assistantWrapper.classList.add('collapsed');
    });
  }
  
  // Add welcome message
  if (chatLog) {
    appendMessage('assistant', 'Hello! How can I help you today?');
  }
  
  // Handle form submission
  if (chatForm) {
    chatForm.addEventListener('submit', handleChatSubmit);
  }
}

// Handle chat form submission
async function handleChatSubmit(event) {
  event.preventDefault();
  
  if (!messageInput) return;
  
  const message = messageInput.value.trim();
  if (!message) return;
  
  // Add user message to chat
  appendMessage('user', message);
  messageInput.value = '';
  
  // Show typing indicator
  const typingIndicator = appendMessage('assistant', '...');
  
  try {
    // Send message to the server
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: message,
        systemPrompt: 'You are a helpful assistant.'
      }),
    });
    
    if (!response.ok) {
      throw new Error('Network response was not ok');
    }
    
    const data = await response.json();
    
    // Update the typing indicator with the actual response
    if (typingIndicator) {
      const responseText = data.choices?.[0]?.message?.content || "I'm sorry, I couldn't process your request.";
      const contentElement = typingIndicator.querySelector('.message-content');
      if (contentElement) {
        contentElement.innerHTML = responseText.replace(/\n/g, '<br>');
      }
    }
    
  } catch (error) {
    console.error('Error:', error);
    if (typingIndicator) {
      const contentElement = typingIndicator.querySelector('.message-content');
      if (contentElement) {
        contentElement.textContent = 'Sorry, there was an error processing your request.';
      }
    }
  }
  
  // Scroll to bottom of chat
  if (chatLog) {
    chatLog.scrollTop = chatLog.scrollHeight;
  }
}

// Helper function to append a message to the chat
function appendMessage(role, content) {
  if (!chatLog) return null;
  
  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${role}-message`;
  
  const contentDiv = document.createElement('div');
  contentDiv.className = 'message-content';
  contentDiv.textContent = content;
  
  messageDiv.appendChild(contentDiv);
  chatLog.appendChild(messageDiv);
  
  // Scroll to bottom
  chatLog.scrollTop = chatLog.scrollHeight;
  
  return messageDiv;
}

// Initialize everything when the page loads
document.addEventListener('DOMContentLoaded', () => {
  initializeTheme();
  initializeChat();
});
  chatLog?.appendChild(article);
  chatLog?.scrollTo({ top: chatLog.scrollHeight, behavior: 'smooth' });
}

  const submitButton = chatForm.querySelector('button');
  if (submitButton) submitButton.disabled = true;

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history: conversation.slice(-6),
        systemPrompt: buildSystemPrompt(),
        context: siteContext,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      appendMessage('system', `Error: ${errorText}`);
      return;
    }

    const data = await response.json();
    appendMessage('assistant', data.reply || 'No response received.');
    conversation.push({ role: 'assistant', content: data.reply || '' });
  } catch (error) {
    appendMessage('system', `Network error: ${error.message}`);
  } finally {
    if (submitButton) submitButton.disabled = false;
    messageInput?.focus();
  }
});

function buildSystemPrompt() {
  return `You are the Adiysk Assistant, a helpful AI concierge embedded on the Adiysk business platform.\n\n` +
    `1. Use the provided page context to answer questions about Adiysk, its solutions for businesses and dropshippers, success stories, resources, and contact details.\n` +
    `2. If the answer is not in the context, be honest and say you cannot find it. Offer to connect the visitor with the Adiysk team via the contact page.\n` +
    `3. Keep responses concise (under 170 words) and invite the visitor to explore relevant sections when helpful.\n` +
    `4. When referencing data, mention the section title so the visitor can navigate there.\n` +
    `5. If the visitor requests actions outside your capabilities (e.g. changing account settings), suggest contacting support.\n`;
}

appendMessage('system', 'Welcome! Ask me anything about Adiysk.');
