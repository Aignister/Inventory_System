export const getCurrentUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user'));
  } catch {
    return null;
  }
};

export const hasRole = (...roles) => {
  const user = getCurrentUser();
  return !!user && roles.includes(user.role);
};