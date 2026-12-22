// Expo's own config plus Sentry's debug ids, which match a crash report to the
// uploaded source map (#359). Browser-only Sentry packages stay out.
const { getSentryExpoConfig } = require('@sentry/react-native/metro')

module.exports = getSentryExpoConfig(__dirname, { includeWebReplay: false, includeWebFeedback: false })
