export function validEmail(email) {
  return email.length<=254 && email.split('@')[0].length<=64 &&
    /^(?!\.)(?!.*\.\.)[a-z0-9_'+.\-]+(?<!\.)@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(email);
}
