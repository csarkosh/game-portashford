/* Last: the pane writes the whole pixel, its own lit colour by its alpha and what it read by the rest, and in the frame's alpha what it hides of the lines behind it. */
color=color*carGlassA+carBehindC*(1.0-carGlassA);
alpha=carHide;
