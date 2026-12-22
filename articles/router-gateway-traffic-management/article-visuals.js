/* ==========================================================
   WEBZONEBW — Router, Gateway & Traffic Management Diagram UI
   Progressive enhancement for the interactive packet-flow diagram.
   ========================================================== */
(function () {
    'use strict';

    var card = document.getElementById('rgPacketFlowCard');
    var caption = document.getElementById('rgPacketFlowCaption');
    if (!card || !caption) return;

    var buttons = card.querySelectorAll('.rg-mode-btn[data-flow-mode]');
    if (!buttons.length) return;

    var descriptions = {
        local: '<strong>Local Subnet (Same LAN):</strong> Workstation <code>192.168.1.10</code> sees destination <code>192.168.1.25</code> is on its own <code>/24</code> subnet. Traffic stays on the local Layer 2 switch — no default gateway or NAT is needed.',
        internet: '<strong>Default Gateway &amp; NAT (External):</strong> Destination <code>93.184.216.34</code> is outside <code>192.168.1.0/24</code>. The packet moves to gateway <code>192.168.1.1</code>, where NAT translates the private source IP to the router\u2019s public IP before forwarding to the ISP.',
        qos: '<strong>QoS Priority Lane (Real-Time VoIP):</strong> Voice and video packets tagged with high DSCP priority bypass bulk download queues inside the router so calls stay clear with low jitter even when the internet link is busy.'
    };

    function setMode(mode) {
        if (!descriptions[mode]) return;
        card.setAttribute('data-flow', mode);
        caption.innerHTML = descriptions[mode];
        Array.prototype.forEach.call(buttons, function (btn) {
            var active = btn.getAttribute('data-flow-mode') === mode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    Array.prototype.forEach.call(buttons, function (btn) {
        btn.addEventListener('click', function () {
            setMode(btn.getAttribute('data-flow-mode'));
        });
    });

    setMode(card.getAttribute('data-flow') || 'internet');
})();
