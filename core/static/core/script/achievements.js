// achievements.js

document.addEventListener('DOMContentLoaded', function() {
    const claimBtn = document.getElementById('claimRewardBtn');
    const modal = document.getElementById('rewardModal');
    const closeModalBtn = document.getElementById('closeModalBtn');

    if (claimBtn) {
        claimBtn.addEventListener('click', function() {
            if (!claimBtn.hasAttribute('disabled')) {
                modal.style.display = 'flex';
                claimBtn.setAttribute('disabled', 'true');
                claimBtn.style.opacity = '0.6';
                claimBtn.style.cursor = 'not-allowed';
                claimBtn.innerHTML = '<i class="fa-solid fa-check"></i> Claimed';
            }
        });
    }

    if (closeModalBtn) {
        closeModalBtn.addEventListener('click', function() {
            modal.style.display = 'none';
        });
    }

    // Close modal on outside click
    window.addEventListener('click', function(event) {
        if (event.target === modal) {
            modal.style.display = 'none';
        }
    });
});
