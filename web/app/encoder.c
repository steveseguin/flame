#include <stddef.h>
#include <lame.h>

lame_t flame_open(int sample_rate, int channels, int bitrate) {
    lame_t g = lame_init();
    if (!g) return NULL;
    lame_set_write_id3tag_automatic(g, 0);
    if ((sample_rate != 44100 && sample_rate != 48000) ||
        (channels != 1 && channels != 2) ||
        lame_set_in_samplerate(g, sample_rate) < 0 ||
        lame_set_out_samplerate(g, sample_rate) < 0 ||
        lame_set_num_channels(g, channels) < 0 ||
        lame_set_mode(g, channels == 1 ? MONO : JOINT_STEREO) < 0 ||
        lame_set_VBR(g, vbr_off) < 0 ||
        lame_set_brate(g, bitrate) < 0 ||
        lame_set_quality(g, 0) < 0 ||
        lame_set_bWriteVbrTag(g, 1) < 0 ||
        lame_init_params(g) < 0 ||
        lame_get_out_samplerate(g) != sample_rate ||
        lame_get_brate(g) != bitrate) {
        lame_close(g);
        return NULL;
    }
    return g;
}
