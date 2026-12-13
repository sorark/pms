package com.sorark.pms.calendar;

import com.sorark.raku.core.error.ApiException;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 内閣府「国民の祝日」CSV（Shift_JIS、1955 年〜翌年、毎年 2 月ごろ翌年分を追加）。URL は pms.calendar.holiday-url で変更できる
 */
@Component
class CaoHolidaySource implements HolidaySource {

    private static final Logger log = LoggerFactory.getLogger(CaoHolidaySource.class);

    private final URI url;
    private final HttpClient client;

    CaoHolidaySource(
            @Value("${pms.calendar.holiday-url:https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv}") String url) {
        this.url = URI.create(url);
        this.client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    @Override
    public byte[] fetch() {
        var request = HttpRequest.newBuilder(url)
                .timeout(Duration.ofSeconds(30))
                .GET()
                .build();
        try {
            var response = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() != 200) {
                log.warn("Holiday CSV download failed: HTTP {} from {}", response.statusCode(), url);
                throw new ApiException(HttpStatus.BAD_GATEWAY, "error.holidayDownload");
            }
            return response.body();
        } catch (IOException e) {
            log.warn("Holiday CSV download failed: {}", e.toString());
            throw new ApiException(HttpStatus.BAD_GATEWAY, "error.holidayDownload");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "error.holidayDownload");
        }
    }
}
