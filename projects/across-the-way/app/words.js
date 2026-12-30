const WORDS = {
  offline: 'You seem to be offline. Check your connection and try again.',
  unreachable: 'The room could not be reached. Check your connection, or reload the page if you had to sign in.',
  sign_in: 'Your sign-in has ended. Reload the page to sign in again.',
  slow_down: 'That was a lot of requests in a short time. Wait a minute, then try again.',
  bad_name: 'Enter a name of 1 to 24 characters.',
  bad_answer: 'Write between 1 and 600 characters.',
  invite_invalid: 'This invite has been used, replaced or has expired. Ask for a new link.',
  own_invite: 'You are signed in as the person who made this room, so you cannot take the other place. Send this link to the other person.',
  link_invalid: 'This device link has been used or has expired, or it belongs to someone else. Make a new one in Room settings on your own device.',
  too_many_devices: 'You already have five devices here. Cancel one first.',
  no_such_device: 'That device was already cancelled.',
  https_only: 'This page must be opened with https.',
  day_closed: 'This question has closed. Answers can be added for seven days.',
  room_full: 'Both people are already in this room.',
};
export const explain = e => WORDS[e.code] || 'Something went wrong on our side. Try again in a moment.';
