package com.mechuri.runary.drawing;

import java.time.LocalDate;
import java.util.List;

/** 알림에 쓰는 이름과 기간. 앱의 runaries.ts(boardName, periodText, periodBeside)와 같은 말이 나와야 한다. */
final class BoardText {

    private static final List<String> COUNTS = List.of("두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열");

    private BoardText() {
    }

    static String name(Board board, String customName, LocalDate today) {
        if (customName != null) {
            return customName;
        }
        return board.getName() != null ? board.getName() : defaultName(board.getStartDate(), board.getEndDate(), today);
    }

    /** 이름 옆에 기간을 붙인다. 이름이 이미 그 기간이면 두 번 쓰지 않는다. */
    static String nameAndPeriod(Board board, String customName, LocalDate today) {
        String name = name(board, customName, today);
        String period = period(board.getStartDate(), board.getEndDate());
        return name.startsWith(period) ? name : name + " · " + period;
    }

    static String defaultName(LocalDate start, LocalDate end, LocalDate today) {
        LocalDate sunday = Board.sundayOf(today);
        if (start.equals(sunday) && end.equals(sunday.plusDays(6))) {
            return "이번 주 러너리즈";
        }
        if (start.getDayOfMonth() == 1 && end.equals(start.plusMonths(1).minusDays(1))) {
            return start.getMonthValue() + "월 러너리즈";
        }
        return period(start, end) + " 러너리즈";
    }

    static String period(LocalDate start, LocalDate end) {
        if (start.equals(end)) {
            return day(start);
        }
        boolean sameMonth = start.getYear() == end.getYear() && start.getMonth() == end.getMonth();
        return day(start) + " ~ " + (sameMonth ? end.getDayOfMonth() + "일" : day(end));
    }

    /** 두, 세, 네 … 열. 한 장은 2명부터 10명까지다. */
    static String count(int people) {
        return COUNTS.get(people - Board.MIN_CELLS);
    }

    private static String day(LocalDate day) {
        return day.getMonthValue() + "월 " + day.getDayOfMonth() + "일";
    }
}
