// Prova: una pagina da 320x480 disegnata con LVGL sul PC, senza scheda e senza finestra.
// Emula un tocco e salva la schermata in PNG. Esce con 0 solo se il tocco ha funzionato.
#include <stdio.h>
#include <string.h>
#include "lvgl.h"

static lv_obj_t * stato;

static void premuto(lv_event_t * e)
{
    LV_UNUSED(e);
    lv_label_set_text(stato, "Tocco ricevuto");
}

int main(int argc, char ** argv)
{
    if(argc < 2) return 2;
    lv_init();
    lv_display_t * d = lv_test_display_create(320, 480);
    lv_display_set_color_format(d, LV_COLOR_FORMAT_RGB565); // lo stesso formato dello schermo vero
    lv_test_indev_create_all();

    lv_obj_t * s = lv_screen_active();
    lv_obj_set_style_bg_color(s, lv_color_hex(0x0B1026), 0);

    lv_obj_t * t = lv_label_create(s);
    lv_label_set_text(t, "Prova 320 x 480");
    lv_obj_set_style_text_color(t, lv_color_white(), 0);
    lv_obj_align(t, LV_ALIGN_TOP_MID, 0, 16);

    static const char * reti[] = {"Rete A   ch 1   -48 dBm", "Rete B   ch 36   -61 dBm", "Rete C   ch 100   -74 dBm"};
    static const int forza[] = {80, 55, 30};
    for(int i = 0; i < 3; i++) {
        lv_obj_t * r = lv_label_create(s);
        lv_label_set_text(r, reti[i]);
        lv_obj_set_style_text_color(r, lv_color_white(), 0);
        lv_obj_set_pos(r, 20, 70 + i * 70);
        lv_obj_t * b = lv_bar_create(s);
        lv_obj_set_size(b, 280, 12);
        lv_obj_set_pos(b, 20, 96 + i * 70);
        lv_bar_set_value(b, forza[i], LV_ANIM_OFF);
    }

    lv_obj_t * b = lv_button_create(s);
    lv_obj_set_size(b, 200, 56);
    lv_obj_align(b, LV_ALIGN_BOTTOM_MID, 0, -60);
    lv_obj_add_event_cb(b, premuto, LV_EVENT_CLICKED, NULL);
    lv_obj_t * bl = lv_label_create(b);
    lv_label_set_text(bl, "Ascolta");
    lv_obj_center(bl);

    stato = lv_label_create(s);
    lv_label_set_text(stato, "In attesa");
    lv_obj_set_style_text_color(stato, lv_color_white(), 0);
    lv_obj_align(stato, LV_ALIGN_BOTTOM_MID, 0, -20);

    lv_test_wait(50);
    lv_test_mouse_click_at(160, 480 - 60 - 28); // centro del pulsante
    lv_test_wait(100);

    lv_test_screenshot_result_t r = lv_test_screenshot_compare(argv[1]); // crea il PNG se manca
    printf("schermata: %d, stato: %s\n", (int)r, lv_label_get_text(stato));
    return strcmp(lv_label_get_text(stato), "Tocco ricevuto") == 0 ? 0 : 1;
}
